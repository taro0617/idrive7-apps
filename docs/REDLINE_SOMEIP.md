# Redline 글로벌·한국형과 TARO의 BMW SOME/IP 대조

로컬 HU 카탈로그와 정적 선언을 대조했다. 아래 커밋은 소스 기준이며 실차 서비스 가용성·전송 주기는 별도 확인 대상이다.

- [글로벌 2.2.13](https://github.com/cauliflowermossgrape/idrive7-apps/tree/0a5f8bb27199cd17b13198de098e7e539512096f/apps/redline) · `0a5f8bb27199`
- [한국형 1.7.74](https://github.com/jaimeen77-cmyk/apps/tree/ce862d49780c418592284796f8c8391274b2ca1b/apps/cluster_redline) · `ce862d49780c`
- TARO 0.1.89 · [app.json](../apps/taro_drive_mode/app.json), [서비스 소유자](../apps/taro_drive_mode/services.js)

## 실제 내비게이션 수신 경로

글로벌은 main.js → navlog.js의 SOURCES를 signals.watch에 연결한다. nav.js가 순정 활성 또는 휴대폰 안내 활성 값을 사용한다. HUD와 Directions가 켜지고 안내 중일 때 GuidanceEventList.queryContent를 1초 간격으로 요청한다. 최대 6개, 활성 안내·차선·본선·목적지를 요청한다. nextIntersection과 휴대폰 메타데이터 가용성은 관측값이다.

한국형은 data-demand.js → worker.js에서 사용하는 기능별로 watch를 구성한다. Guidance 상태·제공자·현재 지시는 알림과 1초 보완 조회를 조합한다. route-events-config.js의 목록은 최대 10개로 활성 안내·본선·목적지·수동 분기점(PASSIVE_MANEUVER_JCT)을 요청한다. native-navigation.js와 hud-guidance.js는 사용 가능한 현재 지시와 목록, 기존 HUD 뷰의 등록 목록·설정·내용을 확인한다. hud-guidance-config.js는 카탈로그에 viewContentChanged가 있으면 이벤트 권한을 조건부 추가한다. 뷰 등록 요청과 기존 뷰 읽기를 구분한다.

한국형의 lane-guidance.js는 CarPlay 투영 차선과 순정 차선의 출처를 구분한다. 순정 currentLaneGuiding은 worker.js에 조건부 처리 코드가 있지만 이 버전의 정적 Guidance 선언에는 빠져 있다. Android Auto 활성 플래그만으로 추천 차선 수신을 보장할 수 없다.

TARO는 services.js에서 MAP·카메라·실시간 TBT의 Guidance를 한 소유자로 공유한다. subscription.js에서 알림 등록 후 초기값을 읽고 늦게 도착한 Getter를 걸러낸다. CP/AA의 활성 플래그는 MAP 전환용이다. 실시간 TBT는 순정 guidanceState 활성과 conclusiveDart, camera_query.js의 공유 queryContent를 사용한다. 최대 8개로 활성 안내·본선·목적지를 요청하며 카메라 사용 시 같은 요청에 단속 유형을 포함한다. HUD Live만으로 휴대폰 전용 안내를 활성화하지 않는다. tbt_guidance.js의 실시간 laneRows는 빈 배열이다. Preview 차선과 실차 차선 수신은 별개다.

## 내비게이션 계약

G / K / T 순서로 글로벌, 한국형, TARO의 정적 접근 권한을 표시한다. ID는 10진수다. r은 읽기, s는 알림, rs는 둘 다 가능하다. 메서드 호출과 방송 이벤트를 필드 구독에서 분리했다.

|서비스 / 버전 / 인스턴스|멤버|G / K / T|Getter 또는 Method|Notifier / Group|
|---|---|---|---|---|
|CarPlayManager 64353 v0.5 / 128|projectedGuidanceActive|rs / rs / rs|2|32770 / [2]|
|CarPlayManager 64353 v0.5 / 128|projectedGuidanceMetadataAvailable|rs / rs / –|10|32775 / [7]|
|Guidance 64282 v7.8 / 128|guidanceState|rs / rs / rs|2|32770 / [2]|
|Guidance 64282 v7.8 / 128|guidingProvider|rs / rs / rs|27|32789 / [21]|
|Guidance 64282 v7.8 / 128|conclusiveDart|rs / rs / rs|28|32790 / [22]|
|Guidance 64282 v7.8 / 128|currentLaneGuiding|rs / – / rs|25|32787 / [19]|
|Guidance 64282 v7.8 / 128|nextIntersection|rs / – / –|9|32777 / [9]|
|GuidanceEventList 64283 v5.0 / 128|queryContent|RPC / RPC / RPC|4|– / []|
|GuidanceRenderedContent 64284 v3.2 / 128|registeredViews|– / r / r|1|32769 / [1]|
|GuidanceRenderedContent 64284 v3.2 / 128|getViewConfig|– / RPC / RPC|5|– / []|
|GuidanceRenderedContent 64284 v3.2 / 128|getViewContent|– / RPC / RPC|3|– / []|
|ProjectedModeGuiding 64309 v1.3 / 128|currentLaneGuiding|rs / rs / rs|7|32772 / [4]|
|AndroidAutoProjectedManager 64371 v1.0 / 128|projectedGuidanceActive|rs / rs / rs|2|32770 / [2]|
|AndroidAutoProjectedManager 64371 v1.0 / 128|projectedGuidanceMetadataAvailable|rs / rs / –|3|32771 / [3]|

## 전체 manifest 대조

선언은 앱에 허용된 최대 범위다. Kit의 공통 차량 신호, 기능별 요구 조건, 선택 서비스 필터, 설치 차량의 SDK에 따라 실행 중 구독은 달라진다. †는 로컬 카탈로그에서 해당 접근 계약이 일치하지 않는 항목이다.
한ㄱ
### 글로벌

28개 인터페이스 · RPC 2, event 2, s 17, rs 35 · 불일치 1건

|전체 인터페이스|선언|필드·메서드·이벤트|
|---|---|---|
|com.harman.infotainment.systemfunctions.tasu.tasu.InternalTasu|기본|RPC · sendTasuRequest<br>event · sendTasuResponse|
|de.bmw.body.Light|선택|s · StatusFunctionsIndicators, StatusFunctionsIndicators2, Indicators|
|de.bmw.chassis.VehicleStabilizationManagement|선택|s · StandStillFunction|
|de.bmw.dass.driverassistanceapplications.LateralCollisionAvoidance|선택|s · lateralCollisionAvoidanceQualifiers<br>event · requestWarningSteeringWheelExteriorMirror|
|de.bmw.infotainment.KombiIF|선택|rs · statusDisplayElectricalPowerDistribution, statusRangeTankStatus|
|de.bmw.infotainment.a4a.carplay.CarPlayManager|선택|rs · projectedGuidanceActive, projectedGuidanceMetadataAvailable|
|de.bmw.infotainment.connectivity.telephony.ConnectivityAggregator|선택|rs · aggregatedCallState|
|de.bmw.infotainment.displaydataserver.DisplayDataServer|선택|rs · functionalLibraryData|
|de.bmw.infotainment.drivingexcitement.Efficiencytainment|선택|rs · statusPowerRelativRecuperation|
|de.bmw.infotainment.drivingexcitement.Efficiencytainment2|선택|rs · statusBatteryTemperature, statusPowerRelativHybrid, statusChargeOfBatteryHybrid<br>s · displayPowerDrive, displayPowerDrive2|
|de.bmw.infotainment.drivingexcitement.FES|선택|rs · statusActualValueTorque2, statusSwitchDriveDynamicSport2, statusFESVehicleDynamicSwitchHMI|
|de.bmw.infotainment.lsc.LSCDataSink|선택|s · statusHighVoltageStorage|
|de.bmw.infotainment.misc.MDrive|선택|s · dataDisplayGearbox<br>rs · controlDisplayMSystems|
|de.bmw.infotainment.navigation.guiding.Guidance|선택|rs · guidanceState, guidingProvider, conclusiveDart, currentLaneGuiding, nextIntersection|
|de.bmw.infotainment.navigation.guiding.GuidanceEventList|선택|RPC · queryContent|
|de.bmw.infotainment.navigation.projectedmodeguiding.ProjectedModeGuiding|선택|rs · currentLaneGuiding|
|de.bmw.infotainment.resetlogic.ResetLogic|선택|rs · currentConsumption, averageConsumption|
|de.bmw.infotainment.sdi.aap.androidautoprojectedmanager.AndroidAutoProjectedManager|선택|rs · projectedGuidanceActive, projectedGuidanceMetadataAvailable|
|de.bmw.infotainment.vehicle.CDS|기본|rs · statusEngineSpeed2, statusEngineTemperature, statusBattery2|
|de.bmw.infotainment.vehicle.CDS2|선택|rs · statusLongitudinalAccelerationMassCenter, statusLateralAccelerationMassCenter<br>s · statusIndicate|
|de.bmw.infotainment.vehicle.TPMS|선택|rs · statusTyrePressure, statusTargetTyrePressure, statusTyreTemperature|
|de.bmw.infotainment.vehicle.Vehicle|선택|rs · statusNewCurrentUnitsStatusExt|
|de.bmw.infotainment.vehicle.Vehicle2|기본|rs · statusCarSpeed2, statusVehiclePartType|
|de.bmw.infrastructure.EnvironmentalInformation|선택|s · ExteriorTemperature|
|de.bmw.infrastructure.VehicleCondition|선택|s · VehicleCondition, vehicleConditionNoCrc|
|de.bmw.infrastructure.VehicleInformation|기본|s · statusGearboxDrive, DataPowerTrain2|
|de.bmw.infrastructure.analytics.BasicDataSet|선택|s · basicDataSet†|
|de.bmw.powertrain.Powertrain|선택|s · dataDisplayGearboxSecure|

### 한국형

21개 인터페이스 · RPC 7, event 1, s 5, rs 27, r 1 · 불일치 8건

|전체 인터페이스|선언|필드·메서드·이벤트|
|---|---|---|
|com.harman.infotainment.systemfunctions.tasu.tasu.InternalTasu|선택|RPC · sendTasuRequest<br>event · sendTasuResponse|
|de.bmw.body.Light|선택|s · StatusFunctionsIndicators, StatusFunctionsIndicators2|
|de.bmw.chassis.SteeringAngle|선택|rs · ActualSteeringAngleDriver†|
|de.bmw.dass.ParkDistanceInformation|선택|rs · RearDistanceNotificationPDC2†, FrontDistanceNotificationPDC2†|
|de.bmw.dass.parking.PDCFunctions|선택|rs · statusFunctionActivePDC†, distanceNotificationFlankProtectionLeft†, distanceNotificationFlankProtectionRight†|
|de.bmw.environmentalmodel.environmentalconditions.Weather|선택|rs · RecognitionWeather†|
|de.bmw.infotainment.KombiIF|선택|rs · statusBordcomputerAverage|
|de.bmw.infotainment.a4a.carplay.CarPlayManager|선택|rs · projectedGuidanceActive, projectedGuidanceMetadataAvailable|
|de.bmw.infotainment.drivingexcitement.Efficiencytainment2|선택|rs · statusPowerRelativHybrid|
|de.bmw.infotainment.drivingexcitement.FES|기본|rs · statusFESVehicleDynamicSwitchHMI, statusActualValueTorque2, statusSwitchDriveDynamicSport2|
|de.bmw.infotainment.gp.gongplayer.IGPCommand|선택|RPC · getAllSampleSets, requestGong, stopGong|
|de.bmw.infotainment.misc.MDrive|선택|s · dataDisplayGearbox|
|de.bmw.infotainment.navigation.guiding.Guidance|선택|rs · guidanceState, guidingProvider, conclusiveDart|
|de.bmw.infotainment.navigation.guiding.GuidanceEventList|선택|RPC · queryContent|
|de.bmw.infotainment.navigation.guiding.GuidanceRenderedContent|선택|r · registeredViews<br>RPC · getViewConfig, getViewContent|
|de.bmw.infotainment.navigation.projectedmodeguiding.ProjectedModeGuiding|선택|rs · currentLaneGuiding|
|de.bmw.infotainment.sdi.aap.androidautoprojectedmanager.AndroidAutoProjectedManager|선택|rs · projectedGuidanceActive, projectedGuidanceMetadataAvailable|
|de.bmw.infotainment.vehicle.CDS|기본|rs · statusEngineSpeed2, statusEngineTemperature, statusBattery2|
|de.bmw.infotainment.vehicle.CDS2|선택|rs · statusInjectionVolume, statusLateralAccelerationMassCenter, statusLongitudinalAccelerationMassCenter|
|de.bmw.infrastructure.EnvironmentalInformation|선택|rs · ExteriorTemperature†|
|de.bmw.infrastructure.VehicleInformation|선택|s · statusGearboxDrive, DataPowerTrain2|

### TARO

14개 인터페이스 · RPC 4, event 1, rs 11, s 6, r 1 · 불일치 0건

|전체 인터페이스|선언|필드·메서드·이벤트|
|---|---|---|
|com.harman.infotainment.systemfunctions.tasu.tasu.InternalTasu|선택|RPC · sendTasuRequest<br>event · sendTasuResponse|
|de.bmw.infotainment.a4a.carplay.CarPlayManager|선택|rs · projectedGuidanceActive|
|de.bmw.infotainment.drivingexcitement.FES|기본|rs · statusFESVehicleDynamicSwitchHMI|
|de.bmw.infotainment.misc.MDrive|선택|s · dataDisplayGearbox<br>rs · controlDisplayMSystems|
|de.bmw.infotainment.navigation.guiding.Guidance|선택|rs · guidanceState, conclusiveDart, currentLaneGuiding, guidingProvider|
|de.bmw.infotainment.navigation.guiding.GuidanceEventList|선택|RPC · queryContent|
|de.bmw.infotainment.navigation.guiding.GuidanceRenderedContent|선택|r · registeredViews<br>RPC · getViewConfig, getViewContent|
|de.bmw.infotainment.navigation.projectedmodeguiding.ProjectedModeGuiding|선택|rs · currentLaneGuiding|
|de.bmw.infotainment.sdi.aap.androidautoprojectedmanager.AndroidAutoProjectedManager|선택|rs · projectedGuidanceActive|
|de.bmw.infotainment.vehicle.CDS|선택|rs · statusEngineSpeed2|
|de.bmw.infotainment.vehicle.Vehicle2|선택|rs · statusCarSpeed2|
|de.bmw.infrastructure.VehicleCondition|선택|s · VehicleCondition, vehicleConditionNoCrc|
|de.bmw.infrastructure.VehicleInformation|선택|s · statusGearboxDrive, DataPowerTrain2|
|de.bmw.powertrain.Powertrain|선택|s · dataDisplayGearboxSecure|

## USB 탐지

실차 인덱스에서 DiagConnectivityUSB.StatusUsbDeviceTree는 진단 메서드이고 USBRWControl은 세션 획득·반환 메서드를 제공한다. 두 서비스 모두 읽기 전용 마운트 경로 알림 필드가 없다. Live Data의 logger.js는 /proc/mounts, LocalSend의 local_files.js는 /media 목록을 읽는다. TARO의 [USB 검사](../apps/taro_drive_mode/USB_DEBUG.md)는 차량 진단 요청 없이 운영체제에서 장치와 접근 권한을 검증한다.
