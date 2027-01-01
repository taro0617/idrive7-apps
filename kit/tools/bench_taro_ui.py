"""TARO-only compatibility with BENCH Kit versions that ignore hidden in build_ui."""
import os
import sys


def main():
    # Use BENCH's own Kit and SDK. Keep all keys in its runtime app-spec.json.
    builder = sys.argv.pop(1)
    sys.path[0] = os.path.dirname(builder)
    import build
    original = build.build_ui

    def visible_ui(spec, *args, **kwargs):
        if spec['id'] == 'taro_drive_mode':
            spec = dict(spec, settings=[s for s in spec['settings'] if not s.get('hidden')])
        return original(spec, *args, **kwargs)

    build.build_ui = visible_ui
    build.main()


if __name__ == '__main__':
    main()
