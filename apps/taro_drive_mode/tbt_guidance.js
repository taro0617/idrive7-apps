'use strict';

// Shared GuidanceEventUnion decoder. Numeric order follows GuidingTypes and CommonTypes.
const { turns, providerName, decodeRows } = require('./tbt_lane_input');
const branches = [null, 'BRANCH_LEFT', 'BRANCH_RIGHT', 'HIGHWAY_IN_LEFT', 'HIGHWAY_IN_RIGHT',
    'HIGHWAY_IN_STRAIGHT', 'HIGHWAY_OUT_LEFT', 'HIGHWAY_OUT_RIGHT', 'HIGHWAY_OUT_STRAIGHT',
    'FORK_LEFT', 'FORK_RIGHT', 'TRIPLE_FORK_LEFT', 'TRIPLE_FORK_RIGHT', 'TRIPLE_FORK_STRAIGHT',
    'OVERPASS', 'UNDERPASS'];
const { metres, names } = require('./camera');

const skip = new Set(['pointOfInterest', 'laneGuiding', 'trafficEvent', 'trafficFlowItem', 'routeSegmentItem',
    'placeholderElement', 'tunnel', 'border', 'tollgate', 'passiveManeuver', 'speedLimitAssist',
    'speedLimit', 'speedCamera', 'speedSectionCamera', 'dangerousCurve', 'schoolZone']);
const maneuvers = new Set(['intersection', 'branch', 'roundabout', 'alongMainRoad', 'laneChange',
    'destinationManeuver', 'vehicleTransportation']);

function nameOf(names, value) {
    if (value && typeof value === 'object') value = value.name === undefined ? value.value : value.name;
    return Number.isInteger(value) ? names[value] : names.includes(value) ? value : null;
}

function symbol(kind, body) {
    if (kind === 'roundabout') {
        const side = nameOf([null, 'LEFT', 'RIGHT'], body.driveDirection);
        const angle = body.exitAngle;
        if (side && Number.isInteger(angle) && angle >= 0 && angle <= 360)
            return 'CIRCLE_' + side + '_' + (Math.round(angle / 15) * 15 % 360);
    }
    if (kind === 'intersection') {
        // The two U-turn sides ignore geometry variations. HARD_* is a
        // distinct 135-degree turn in the G02 catalogue, never a U-turn.
        const turn = nameOf(turns, body.direction);
        return turn && turn !== 'NONE' ? turn : 'FOLLOW';
    }
    if (kind === 'destinationManeuver') {
        return body.isCheckeredFlag === true ? 'DESTINATION' : 'FOLLOW';
    }
    if (kind === 'alongMainRoad' || kind === 'laneChange') {
        const side = kind === 'laneChange' ? body.changeSide : body.mainRoadDirection;
        const value = nameOf(kind === 'laneChange' ? [null, 'LEFT', 'RIGHT'] : ['LEFT', 'RIGHT'], side);
        if (value) return 'BRANCH_' + value;
    }
    if (kind === 'branch') {
        const fork = nameOf(branches, body.branchType);
        if (fork === 'OVERPASS') return 'over';
        if (fork === 'UNDERPASS') return 'under';
        if (fork) return fork;
    }
    return 'FOLLOW';
}

function decodeDart(raw) {
    const event = raw && raw[names.cell];
    if (!event || typeof event !== 'object') return null;
    const keys = Object.keys(event).filter(k => event[k] && typeof event[k] === 'object' && !Array.isArray(event[k]));
    if (keys.length !== 1) return null;
    const kind = keys[0], body = event[kind];
    // A camera / POI cell is not an unknown turn. Never give it a navigation symbol.
    if (skip.has(kind) || body[names.invalid] || (!maneuvers.has(kind) && !body[names.formatted])) return null;
    const parts = body.description && body.description.elements;
    const street = Array.isArray(parts) ? parts.slice(0, 12).map(x =>
        x && typeof x.text === 'string' ? x.text.slice(0, 96) : '').join(' ').replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 96) : '';
    const formatted = body[names.formatted];
    let distance = metres(formatted);
    // The camera decoder is deliberately stricter. Only accept explicit
    // grouped metre strings for the turn display, never infer rawDistance.
    if (distance === null && formatted && [names.meter, 4].includes(formatted.unit) &&
        typeof formatted.distance === 'string') {
        const digits = formatted.distance.trim().replace(/\s*m$/i, '');
        if (/^\d{1,3}([, \u00a0]\d{3})$/.test(digits)) distance = Number(digits.replace(/[, \u00a0]/g, ''));
    }
    const currentMetres = Number.isFinite(distance) ? Math.round(distance) : null;
    const current = symbol(kind, body);
    const artwork = kind === 'laneChange' && current.indexOf('BRANCH_') === 0 ?
        current.replace('BRANCH_', 'CHANGE_') : current;
    const exitNo = kind === 'roundabout' && current !== 'FOLLOW' &&
        Number.isInteger(body.exitNumber) && body.exitNumber > 0 && body.exitNumber < 100 ? body.exitNumber : null;
    if (!Object.keys(body).length) return null;
    const d = body.distanceToDestination;
    const uid = Number.isInteger(body.uid) && body.uid >= 0 ? body.uid : null;
    return { live: true, current, artwork, exitNo, currentMetres, street, laneRows: [], uid,
        remaining: Number.isFinite(d) && d >= 0 && d < 0xffffffff ? d : null };
}

// 150 m is the Redline second-turn display policy, not an enum. Rounded
// distances decide visibility only. Do not show their difference as a gap.
function addNext(first, second) {
    if (!second || second.current === 'FOLLOW' ||
        (first.uid !== null && second.uid !== null && second.uid < first.uid)) return first;
    const precise = first.remaining !== null && second.remaining !== null &&
        first.remaining > second.remaining ? first.remaining - second.remaining : null;
    const gap = precise !== null ? precise :
        first.currentMetres !== null && second.currentMetres !== null ?
            second.currentMetres - first.currentMetres : null;
    if (gap === null || gap < 0 || gap > 150 ||
        (gap === 0 && first.current === second.current && first.street === second.street)) return first;
    first.next = second.current;
    first.nextArtwork = second.artwork;
    first.nextExit = second.exitNo;
    first.nextMetres = precise === null ? null : Math.round(precise);
    return first;
}

// The event list describes future turns. A union marked as an auxiliary
// event (including camera and lane entries) cannot become the current turn.
function firstTurn(reply) {
    const code = reply && reply[names.error];
    if (code !== undefined && code !== 0 && code !== 'NO_ERROR') return null;
    const views = reply && reply[names.view];
    const rows = Array.isArray(views) && views[0] && views[0][names.events];
    if (!Array.isArray(rows)) return null;
    let primary = null;
    for (let i = 0; i < Math.min(rows.length, 8); i++) {
        const cell = rows[i];
        if (!cell || typeof cell !== 'object') continue;
        const value = decodeDart(cell[names.cell] ? cell : { [names.cell]: cell });
        if (!value) continue;
        if (primary) return addNext(primary, value);
        primary = value;
    }
    return primary;
}

// An instruction is not a heartbeat. A BMW turn can stay unchanged at a light.
// Only the polled list has a 3 s lease. Invalidation is scoped to one route.
class LiveGuidance {
    constructor(request, clock) {
        this.clock = clock || { later: setTimeout, cancel: clearTimeout };
        this.request = request;
        this.active = this.enabled = false;
        this.provider = null;
        this.routeKey = null;
        this.revision = 0;
        this.clear();
    }
    cancelTimer() {
        if (this.timer !== null && this.timer !== undefined) this.clock.cancel(this.timer);
        this.timer = null;
        this.serial = (this.serial || 0) + 1;
    }
    clear() {
        this.cancelTimer();
        this.revision++;
        this.early = [null, null];
        this.rows = [];
        this.laneTurn = null;
        this.rowToken = '[]';
        this.waiting = true;
        this.sample = this.dart = this.events = this.rendered = null;
        this.viewUntil = 0;
        this.source = '-';
    }
    // Select only a confirmed active route. A projected provider may
    // remain set after guidance ends. It must never activate the HUD.
    sync(model) {
        if (!this.enabled) return;
        const nav = model.NAV.fields[0];
        const guided = id => model[id].fields[0].normalized === 'Active';
        const phone = guided('CP'), auto = guided('AA');
        const source = phone && auto ? null : phone ? 'CP' : auto ? 'AA' : guided('NAV') ? 'NAV' : null;
        if (source !== this.routeKey && this.active) this.route(false);
        this.routeKey = source;
        this.route(source ? true : !nav.receivedAt && nav.normalized === 'Unknown' ? null : false);
        if (source && this.early) {
            const initial = this.early[source === 'NAV' ? 0 : 1];
            this.early = null;
            if (initial && Date.now() - initial.time < 3000) this.acceptRows(initial.rows);
        }
    }
    accepts(projected) {
        const phone = this.routeKey === 'CP' || this.routeKey === 'AA';
        if (!this.routeKey || phone !== projected) return false;
        if (!this.provider) return true;
        if (!phone) return this.provider === 'NONE';
        return this.provider === (this.routeKey === 'CP' ? 'CAR_PLAY' : 'ANDROID_AUTO');
    }
    changeProvider(raw) {
        const next = providerName(raw);
        if (next === this.provider) return;
        const old = this.provider;
        this.provider = next;
        if (!old && this.accepts(this.routeKey === 'CP' || this.routeKey === 'AA')) return;
        this.resetLanes();
    }
    resetLanes() {
        this.rows = [];
        this.rowToken = '[]';
        this.laneTurn = null;
        if (this.active && this.sample && this.sample.laneRows.length) this.select();
    }
    lanes(projected, raw) {
        if (!this.enabled || (!this.active && !this.waiting)) return;
        // Notifier/getter order is unspecified across services. Keep only
        // two bounded startup snapshots until an actual route is confirmed.
        if (!this.active) {
            this.early[projected ? 1 : 0] = { rows: decodeRows(raw), time: Date.now() };
            return;
        }
        if (this.accepts(projected)) this.acceptRows(decodeRows(raw));
    }
    acceptRows(rows) {
        if (!this.accepts(this.routeKey !== 'NAV')) return;
        const token = JSON.stringify(rows);
        if (this.rowToken === token) return;
        this.rows = rows;
        this.rowToken = token;
        this.laneTurn = null;
        if (this.active) this.select();
    }
    offline() {
        this.route(false);
        this.provider = this.routeKey = null;
        this.early = [null, null];
        this.waiting = true;
    }
    route(active) {
        if (!this.enabled) return;
        // Unknown on initial bind: a turn getter can beat the state getter.
        if (active === null && !this.active) return;
        if (!active) {
            if (!this.active && !this.waiting) return;
            const redraw = this.active || !!this.sample;
            this.active = false;
            this.clear();
            this.waiting = false;
            this.early = null;
            if (redraw) this.request('vehicle');
            return;
        }
        if (this.active) return;
        this.active = true;
        this.waiting = false;
        this.cancelTimer();
        this.revision++;
        if (this.dart) this.select();
        else this.request('vehicle');
    }
    receive(raw) {
        if (!this.enabled || (!this.active && !this.waiting)) return;
        this.dart = decodeDart(raw);
        if (!this.active) {
            this.expire('dart');
            return;
        }
        this.select();
    }
    needsView() {
        return this.enabled && this.active && !this.dart && !this.events;
    }
    view(event, revision) {
        if (revision !== this.revision || !this.needsView()) return;
        this.rendered = event && decodeDart({ [names.cell]: event });
        this.viewUntil = this.rendered ? Date.now() + 3000 : 0;
        this.expire('rendered');
        this.select();
    }
    list(reply, revision) {
        if (!this.active || !this.enabled || this.revision !== revision) return;
        this.events = firstTurn(reply);
        if (this.events || !this.rendered) this.expire('events');
        this.select();
    }
    expire(key) {
        this.cancelTimer();
        if (!this[key]) return;
        const serial = this.serial;
        this.timer = this.clock.later(() => {
            if (serial !== this.serial) return;
            this.timer = this[key] = null;
            if (this.active) this.select();
        }, 3000);
    }
    select() {
        if (this.events || this.dart || Date.now() >= this.viewUntil) this.rendered = null;
        const next = this.events || this.dart || this.rendered;
        this.source = this.events ? 'List' : this.dart ? 'Dart' : this.rendered ? 'HUD view' : '-';
        // BMW can notify lanes before the first turn. Retain those rows
        // for that turn only. Distance changes are not a new manoeuvre.
        const identity = next && (next.uid === null ? next.current + '/' + next.street : next.uid);
        if (this.laneTurn !== null && identity !== this.laneTurn) {
            this.rows = [];
            this.rowToken = '[]';
        }
        this.laneTurn = this.rows.length ? identity : null;
        const last = this.sample;
        if (next === last || (next && last && last.laneRows === this.rows && next.current === last.current && next.artwork === last.artwork &&
            next.nextArtwork === last.nextArtwork &&
            next.currentMetres === last.currentMetres && next.street === last.street &&
            next.exitNo === last.exitNo && next.nextExit === last.nextExit &&
            next.next === last.next && next.nextMetres === last.nextMetres)) return;
        this.sample = next && Object.assign({}, next, { laneRows: this.rows });
        this.request('vehicle');
    }
}

module.exports = { decodeDart, firstTurn, LiveGuidance };
