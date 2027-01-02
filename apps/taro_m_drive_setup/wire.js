'use strict';

// Wire constants for the local ID7 catalog. No catalog lookup on the HU.
const services = {
    'fes': 'de.bmw.infotainment.drivingexcitement.FES',
    'md': 'de.bmw.infotainment.misc.MDrive',
    'vi': 'de.bmw.infrastructure.VehicleInformation'
};
const fields = {
    'mode': 'statusFESVehicleDynamicSwitchHMI',
    'strategy': 'statusFESDriveStrategy',
    'dynamics': 'statusFESDriveDynamics',
    'gearbox': 'dataDisplayGearbox',
    'control': 'controlDisplayMSystemsMDrive',
    'position': 'statusGearboxDrive'
};
const setters = {
    'mode': 'fesVehicleDynamicSwitchHMI',
    'engine': 'fesDriveStrategy',
    'chassis': 'fesDriveDynamics',
    'logic': 'operationMSystemsMDrive'
};
const members = {
    'mode': 'actualValueModeDrivingExperience',
    'engine': 'statusSportClusterGroupEngineDrivingExperience',
    'steering': 'statusSportClusterGroupHandlingDrivingExperience',
    'suspension': 'statusSportClusterGroupVerticalDynamicsDrivingExperience',
    'logic': 'displayDriveLogicGearbox',
    'position': 'statusActualStageDrive',
    'program': 'displayProgramGearbox',
    'control': 'controlDisplayMSystemsDLMDrive'
};
const commands = {
    'mode': 'operationTargetModeDrivingExperience',
    'engine': 'operationSportClusterGroupEngineDrivingExperience',
    'steering': 'operationSportClusterGroupHandlingDrivingExperience',
    'suspension': 'operationSportClusterGroupVerticalDynamicsDrivingExperience',
    'logic': 'operationMSystemsDLMDrive'
};
const modeBase = {
    'operationSetupStartUpModusDrivingExperience': 'SIGNAL_UNBEFUELLT',
    'operationUpdateTargetModusDrivingExperience': 3
};
const engineBase = {
    'operationECOFunctionSailingDrivingExperience': 'SIGNAL_UNGUELTIG',
    'operationECOFunctionMSADrivingExperience': 'SIGNAL_UNGUELTIG',
    'operationSportFunctionShiftAssistantDrivingExperience': 'SIGNAL_UNGUELTIG',
    'operationSportClusterRPMPathDrivingExperience': 'SIGNAL_UNGUELTIG',
    'operationSportClusterGroupEngineDrivingExperience': 'SIGNAL_UNGUELTIG',
    'operationIndividualisationResetDriveDrivingExperience': 'SIGNAL_UNBEFUELLT',
    'operationAdjustSailingVehicle': 'SIGNAL_UNBEFUELLT',
    'operationAdjustEngineSoundVehicle': 'SIGNAL_UNBEFUELLT',
    'operationEfficiencyTrainer': 'SIGNAL_UNBEFUELLT',
    'operationToggleBatteryControl': 'SIGNAL_UNBEFUELLT',
    'operationSetupPreferenceElectricDriveDriving': 'SIGNAL_UNBEFUELLT',
    'statusMSAActivation': 'SIGNAL_UNBEFUELLT',
    'operationToggleElectricMode': 'SIGNAL_UNBEFUELLT'
};
const chassisBase = {
    'operationSportClusterGroupVerticalDynamicsDrivingExperience': 'SIGNAL_UNGUELTIG',
    'operationSportClusterGroupHandlingDrivingExperience': 'SIGNAL_UNGUELTIG',
    'operationECOClusterGroupVerticalDynamicsDrivingExperience': 'SIGNAL_UNGUELTIG',
    'operationECOClusterGroupHandlingDrivingExperience': 'SIGNAL_UNGUELTIG',
    'operationIndividualisationResetChassisDrivingExperience': 'SIGNAL_UNBEFUELLT',
    'operationComfortClustergroupVerticalDynamicsDrivingexperience': 'SIGNAL_UNGUELTIG',
    'operationComfortClustergroupHandlingDrivingexperience': 'SIGNAL_UNGUELTIG',
    'operationSportFunctionBrakePedalDrivingExperience': 'SIGNAL_UNBEFUELLT',
    'operationSportClusterGroupDrivingDynamicsDrivingExperience': 'SIGNAL_UNBEFUELLT'
};
const logicBase = {
    'operationMSystemsDriftAufzeichnungMDrive': 'KEINE_BEDIENUNG',
    'operationMSystemsDriftResetMDrive': 'KEINE_BEDIENUNG',
    'operationMSystemsFahrmodusDriftMDrive': 'KEINE_BEDIENUNG',
    'operationMSystemsFahrmodusINQYMDrive': 'KEINE_BEDIENUNG',
    'operationMSystemsTRCLMDrive': 'KEINE_AENDERUNG',
    'operationMSystemsBBLMDrive': 'KEINE_AENDERUNG',
    'operationMSystemsAWMDrive': 'KEINE_AENDERUNG',
    'operationMSystemsBRPDMDrive': 'KEINE_AENDERUNG',
    'operationMSystemsENGMDrive': 'KEINE_AENDERUNG',
    'operationMSystemsVDCMDrive': 'KEINE_AENDERUNG',
    'operationMSystemsEPSMDrive': 'KEINE_AENDERUNG',
    'operationMSystemsADRMDrive': 'KEINE_AENDERUNG',
    'operationMSystemsRECUMDrive': 'KEINE_AENDERUNG',
    'operationMSystemsFahrmodusMDrive': 'SIGNAL_UNBEFUELLT',
    'operationMSystemsDLMDrive': 'NO_CHANGE',
    'operationMSystemsSOUMDrive': 'NO_CHANGE'
};
const names = {
    'mode': {
        '7': 'ECO_PRO_EFFICIENT',
        '9': 'ECO_PRO_INDIVIDUAL',
        '4': 'COMFORT',
        '1': 'SPORT_DYNAMIC',
        '2': 'SPORT_EXPERT',
        '3': 'SPORT_INDIVIDUAL'
    },
    'engine': {
        '1': 'NORMAL__B',
        '2': 'SPORT__S',
        '3': 'RACE__SE'
    },
    'steering': {
        '1': 'NORMAL',
        '2': 'DIREKT'
    },
    'suspension': {
        '1': 'NORMAL',
        '2': 'STRAFF'
    },
    'logic': {
        '1': '_1',
        '2': '_2',
        '3': '_3'
    },
    'program': {
        '0': 'DUNKELSCHALTUNG',
        '1': 'S_MINUS_PROGRAMM',
        '2': 'M_MINUS_PROGRAMM'
    },
    'control': {
        '1': 'PROGRAM1',
        '2': 'PROGRAM2',
        '4': 'PROGRAM3',
        '9': 'PROGRAM1_NOT_INTERACTIVE',
        '10': 'PROGRAM2_NOT_INTERACTIVE',
        '12': 'PROGRAM3_NOT_INTERACTIVE'
    },
    'position': {
        '1': 'P',
        '2': 'R',
        '3': 'N',
        '4': 'D'
    }
};
const programs = {
    '1': 'PROGRAM1',
    '2': 'PROGRAM2',
    '3': 'PROGRAM3'
};
module.exports = { services, fields, setters, members, commands, modeBase, engineBase, chassisBase, logicBase, names, programs };
