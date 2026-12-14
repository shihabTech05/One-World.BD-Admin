import type { TranslationDictionary } from './en';

export const SR_CYRL_RS_TRANSLATIONS: TranslationDictionary = {
  brandName: 'One World.BD',
  brandAdminTag: 'Админ',
  brandEmblemBangladeshAlt: 'Државни амблем Бангладеша',
  brandEmblemSerbiaAlt: 'Грб Републике Србије',
  brandIdentityAriaLabel: 'One World.BD — Идентитет верификације Бангладеша и Србије',
  languageLabel: 'Језик',
  english: 'English',
  bengali: 'বাংলা',
  serbian: 'Српски',
  workspaceSelector: 'Овлашћени радни простор',
  workspaceBangladesh: 'Канцеларија у Бангладешу',
  workspaceSerbia: 'Канцеларија у Србији',
  workspaceAdministration: 'Супер админ',
  collapseSidebar: 'Скупи бочну траку',
  expandSidebar: 'Прошири бочну траку',
  openNavigation: 'Отвори мени за навигацију',
  closeNavigation: 'Затвори мени за навигацију',
  accountMenu: 'Мени налога',
  signOut: 'Одјави се',
  back: 'Назад',
  cancel: 'Откажи',
  save: 'Сачувај измене',
  confirm: 'Потврди',
  submit: 'Пошаљи',
  retry: 'Покушај поново',
  clearFilters: 'Очисти филтере',
  close: 'Затвори',
  searchLabel: 'Претрага',
  searchPlaceholder: 'Претражи по референци, подносиоцу или компанији',
  rowsPerPage: 'Редова по страни',
  noRecords: 'Нема доступних записа',
  noMatchingRecords: 'Нису пронађени одговарајући записи',
  viewDetails: 'Отвори предмет',
  resumeDraft: 'Настави нацрт',
  fixtureBanner:
    'Активни су синтетички развојни подаци за тестирање компоненти. Не обавља се стварна државна верификација нити финансијска обрада.',
  connectedBanner: 'Повезано са ауторитативним One World.BD API сервисом.',

  // Navigation items
  navBdDashboard: 'Ред захтева',
  navBdAssistedIntake: 'Асистирани пријем',
  navRsDashboard: 'Предмети у Србији',
  navRsEmployers: 'Групе послодаваца',
  navRsEscalations: 'Рокови и ескалације',
  navAdminOverview: 'Преглед',
  navAdminStaff: 'Особље и приступ',
  navAdminCorrections: 'Контролисане корекције',
  navAdminPolicies: 'Политике и календар',
  navAdminAudit: 'Активности и ревизија',
  navAdminCatalogue: 'UI, API и матрица ревизије',

  // Login SC20 & Auth
  loginTitle: 'Пријава особља',
  loginSubtitle: 'Пријавите се за приступ свом овлашћеном One World.BD радном простору.',
  loginEmailLabel: 'Имејл адреса особља',
  loginEmailPlaceholder: 'name@oneworldbd.org',
  loginDevAccountPlaceholder: 'Изаберите профил особља или унесите имејл',
  loginDevAccountHint: 'Развојни режим тестирања: изаберите синтетички профил или унесите имејл.',
  loginPasswordLabel: 'Лозинка',
  loginButton: 'Пријави се',
  loginBrandHeading: 'Интегрисано управљање канцеларијама',
  loginBrandSubtitle:
    'Координисана верификација кроз Канцеларију у Бангладешу, Канцеларију у Србији и Супер админа.',
  loginHighlightBdDesc: 'Асистирани пријем, преглед доказа и овлашћени пренос предмета.',
  loginHighlightRsDesc: 'Провера послодаваца, инспекција од 30 критеријума и објава извештаја.',
  loginHighlightAdminDesc: 'Управљање улогама особља, политикама и дневником ревизије.',
  loginPreviewLabel: 'Преглед тока верификације',
  loginPreviewStep1: 'Пријем',
  loginPreviewStep2: 'Бангладеш',
  loginPreviewStep3: 'Србија',
  loginDevProfileTitle: 'Синтетички развојни профили особља',
  loginDevProfileHint:
    'Само за развојно тестирање. Приступ радним просторима и дозвољене радње одражавају овлашћену сесију особља.',
  loginPolicyNote:
    'Управљана верификована пријава са активном улогом и овлашћењем канцеларије. Без обавезних ограничења уређаја или мреже.',
  loginRecoveryNote:
    'Потребна вам је помоћ при пријави? Обратите се руководиоцу канцеларије или Супер админу за управљање приступом.',
  authValidationMissingCredentials:
    'Унесите исправну имејл адресу особља и лозинку (најмање 6 карактера).',
  authInvalidCredentials: 'Неисправна имејл адреса особља или лозинка.',
  authAccountInactive: 'Ваш налог особља је неактиван, чека активацију или је опозван.',
  authAccountSuspended:
    'Ваш налог особља је тренутно суспендован. Обратите се руководиоцу канцеларије или Супер админу.',
  authUnauthorizedStaff:
    'Вашем налогу није додељен активан овлашћени Админ радни простор или улога особља.',
  authInvalidTokenResponse:
    'Одговор аутентификације није садржао важећи управљани приступни токен.',
  authSessionExpired: 'Ваша сесија је истекла. Пријавите се поново да бисте наставили.',
  authSessionRevoked:
    'Ваша сесија особља или овлашћење улоге је опозвано. Пријавите се поново да бисте наставили.',
  authSessionInactive: 'Ваша сесија особља више није активна. Пријавите се поново.',
  authSessionMalformed:
    'Подаци о овлашћењу сесије недостају или нису усклађени. Пријавите се поново ради верификоване сесије.',
  authLogoutServerRevocationFailed:
    'Локални подаци сесије су обрисани, али опозив сесије на серверу није могао бити потврђен. Затворите прегледач или контактирајте администратора на дељеном уређају.',
  authNetworkUnavailable:
    'Није могуће повезати се са сервисом за аутентификацију. Проверите мрежну везу и покушајте поново.',
  authRestoreNetworkError:
    'Привремена мрежна грешка при провери сачуване сесије. Приступ радном простору остаје закључан до провере.',
  authRetryVerification: 'Понови проверу сесије',
  authWorkspaceDenied:
    'Прелазак у радни простор одбијен је према активној улози и овлашћењу канцеларије.',
  authSignInFailed: 'Пријава није успела.',

  // Unauthorized, Not Found & Error Boundary
  unauthorizedTitle: 'Приступ радном простору је одбијен',
  unauthorizedDescription:
    'Ваша активна улога особља и опсег канцеларије не дозвољавају приступ овој рути. Вратите се у овлашћени радни простор или се пријавите другим налогом.',
  notFoundTitle: 'Страница није доступна',
  notFoundDescription:
    'Тражена Админ рута не постоји или није доступна у овом радном простору. Вратите се у овлашћени радни простор.',
  returnToWorkspace: 'Врати се у овлашћени радни простор',
  errorBoundaryTitle: 'Није могуће приказати овај преглед',
  errorBoundaryMessage:
    'Неочекиван проблем интерфејса спречио је приказ овог екрана. Покушајте поново или се вратите у овлашћени радни простор.',
  errorBoundaryReturn: 'Врати се у радни простор',
  errorGenericRequestFailed:
    'Тражена радња није могла бити завршена. Покушајте поново или контактирајте подршку ако се проблем настави.',
  errorForbidden:
    'Ваша активна улога особља и овлашћење канцеларије не дозвољавају ову радњу.',
  errorNotFound:
    'Тражени запис или ресурс није пронађен.',
  errorRevisionConflict:
    'Овај запис је у међувремену измењен. Освежите податке да бисте учитали најновију верзију и покушајте поново.',
  errorValidationFailed:
    'Нека обавезна поља или вредности нису исправни. Проверите унете податке и покушајте поново.',
  errorRateLimited:
    'Послато је превише захтева у кратком периоду. Сачекајте тренутак и покушајте поново.',
  errorServerUnavailable:
    'Сервис One World.BD је привремено недоступан. Покушајте поново ускоро.',
  errorNetworkUnavailable:
    'Није могуће повезати се са сервисом One World.BD. Проверите мрежну везу и покушајте поново.',
  errorMalformedResponse:
    'Сервис је вратио неочекиван формат одговора. Покушајте поново или контактирајте подршку.',
  errorRequestCancelled:
    'Захтев је отказан пре завршетка.',
  errorOperationContract:
    'Овај захтев није могао бити потврђен према овлашћеном API уговору.',
  errorConfigMissingProdApi:
    'Продукциона API адреса није подешена. Обратите се системском администратору.',
  errorConfigInvalidApiUrl:
    'Подешена API адреса није исправна. Обратите се системском администратору.',
  errorConfigCandidateForbidden:
    'Продукциона пријава не може користити пробну адресу. Обратите се системском администратору.',
  errorConfigInsecureProtocol:
    'Потребна је безбедна HTTPS API адреса. Обратите се системском администратору.',
  errorConfigGeneric:
    'API конфигурација апликације је непотпуна. Обратите се системском администратору.',
  errorCaseLoadFailed:
    'Није могуће учитати детаље предмета. Покушајте поново.',
  errorOperationSaveFailed:
    'Није могуће сачувати измене. Проверите унете податке и покушајте поново.',
  loadingWorkspaceAria: 'Учитавање приказа радног простора',

  // Shared Documents & Previews
  docPreviewTitle: 'Преглед',
  docRemoveLabel: 'Уклони',
  docPrintPreview: 'Преглед за штампу',
  docDownloadCopy: 'Преузми овлашћену копију',
  docReferenceLabel: 'Референца документа',
  docRecordedTimestampLabel: 'Време евидентирања',
  docContentDigestLabel: 'Криптографски сажетак',
  docSupportedFormatsHint: 'Подржани формати: PDF, JPG, PNG до 10 MiB.',
  docUploadReady: 'Изабери датотеку',
  docReplaceFile: 'Замени датотеку',
  docUploading: 'Отпремање…',
  docAttachedBadge: 'Приложено',
  docMissingRequired: 'Недостаје обавезна датотека',
  docInvalidTypeError: 'Неподржан формат датотеке. Отпремите само PDF, JPG или PNG датотеке.',
  docMaxSizeError: 'Датотека прелази максимално ограничење од 10 MiB.',
  docUploadFailed: 'Отпремање датотеке није успело. Покушајте поново.',
  docRemoveFailed: 'Уклањање приложене датотеке није успело.',

  // Bangladesh Office
  bdPageTitle: 'Захтеви Канцеларије у Бангладешу',
  bdPageSubtitle: 'Прегледајте поднете грађанске, компанијски асистиране и канцеларијски асистиране захтеве.',
  bdMetricDraftUnpaid: 'Нацрт / неплаћено',
  bdMetricPaidReview: 'Плаћено на прегледу',
  bdMetricReadyTransferred: 'Спремно / пренето',
  bdColReference: 'Референца',
  bdColApplicant: 'Подносилац',
  bdColSubmitted: 'Датум подношења',
  bdColPaidStatus: 'Статус плаћања',
  bdColRouting: 'Усмеравање',
  bdColReviewStatus: 'Статус прегледа',
  bdColSource: 'Извор',
  bdColAssignee: 'Задужено лице',
  bdColAction: 'Следећа радња',
  bdFilterAllSources: 'Сви извори',
  bdFilterAllStatuses: 'Сви статуси',
  bdFilterAllCompanies: 'Све компаније подносиоци',
  bdStartAssistedIntake: 'Нови асистирани захтев',
  bdTabDetails: 'Детаљи захтева',
  bdTabReview: 'Преглед доказа',
  bdTabPayments: 'Плаћања (само за читање)',
  bdTabTransfer: 'Пренос у Србију',
  bdTabReleasedReport: 'Објављени извештај',
  bdReadOnlyPaymentNotice:
    'Исходе плаћања евидентира серверски систем плаћања и особље их може само прегледати. Ручно означавање плаћања није дозвољено.',
  bdTransferAction: 'Потврди пренос у Канцеларију у Србији',
  bdIssueRequestAction: 'Пошаљи захтев за доказе',
  bdAssignAction: 'Додели прегледача',
  bdSaveReviewAction: 'Сачувај провере прегледа',
  bdCompleteReviewAction: 'Заврши преглед',
  bdReopenReviewAction: 'Поново отвори преглед',
  bdCompanyDrilldown: 'Преглед компаније подносиоца',
  bdFilterByCompany: 'Филтрирај ред по компанији',
  bdCompanyDrawerSubtitle: 'Захтеви поднети преко овог овлашћеног налога компаније.',
  bdAssistedRestrictedTitle: 'Асистирани пријем је ограничен',
  bdAssistedRestrictedDesc:
    'Ваша активна улога у Канцеларији у Бангладешу не овлашћује креирање асистираних захтева.',
  bdAssistedSaveDraft: 'Сачувај нацрт',
  bdAssistedCancelDraft: 'Откажи нацрт',
  bdAssistedStep1: 'Корак 1: Избор услуге',
  bdAssistedStep2: 'Корак 2: Идентитет подносиоца и фотографија',
  bdAssistedStep3: 'Корак 3: Послодавац и понуда за посао',
  bdAssistedStep4: 'Корак 4: Пратећа документација',
  bdAssistedStep5: 'Корак 5: Преглед и закључавање',
  bdAssistedStep6: 'Корак 6: Симулирано плаћање и потврда',
  bdAssistedContinue: 'Настави',
  bdAssistedFinalizeLock: 'Заврши и закључај захтев',
  bdAssistedDraftSaved: 'Нацрт асистираног захтева је сачуван.',
  bdAssistedDraftCancelled: 'Нацрт асистираног захтева је отказан.',

  // Serbia Office
  rsPageTitle: 'Предмети верификације Канцеларије у Србији',
  rsPageSubtitle:
    'Управљајте верификованим групама послодаваца, локацијама рада и смештаја, инспекцијама са 30 критеријума, одлукама и дистрибуцијом извештаја.',
  rsMetricPending: 'На чекању пријема',
  rsMetricProcessing: 'У обради и инспекцији',
  rsMetricEscalations: 'Отворене ескалације',
  rsMetricUnlinked: 'Неповезани послодавци',
  rsColClientRef: 'Референца клијента',
  rsColApplicant: 'Подносилац',
  rsColReceived: 'Датум пријема',
  rsColAgeBand: 'Временски појас',
  rsColEmployerGroup: 'Верификовани послодавац',
  rsColSource: 'Извор и компанија',
  rsColStatus: 'Тренутни статус',
  rsColAssignee: 'Задужено лице',
  rsEmployersTitle: 'Верификоване групе послодаваца',
  rsEmployersSubtitle:
    'Верификовани послодавци у Србији повезани путем званичног регистра. Компаније подносиоци остају строго одвојене од послодаваца у Србији.',
  rsEscalationsTitle: 'Старост предмета, подсетници и ескалације',
  rsEscalationsSubtitle:
    'Радно време Europe/Belgrade (понедељак–четвртак 10:00–16:00, петак 10:00–14:00).',
  rsTabCaseSites: 'Предмет и локације',
  rsTabEvidence: 'Докази и захтеви',
  rsTabInspection: 'Инспекција у 3 области (30 критеријума)',
  rsTabDecision: 'Одлука и евалуација',
  rsTabReport: 'Извештај и дистрибуција',
  rsAreaEmployer: 'Област 1: Инспекција послодавца (EM01–EM10)',
  rsAreaWorkplace: 'Област 2: Инспекција радног места (WO01–WO10)',
  rsAreaAccommodation: 'Област 3: Инспекција смештаја (AC01–AC10)',
  rsOutcomeSatisfactory: 'Задовољавајуће',
  rsOutcomeUnsatisfactory: 'Незадовољавајуће',
  rsOutcomeNotApplicable: 'Није применљиво',
  rsOutcomeUnableToVerify: 'Није могуће проверити',
  rsReceiveTransfer: 'Прими пренос',
  rsStartProcessing: 'Започни обраду',
  rsLockInspection: 'Закључај инспекцију',
  rsStartReinspection: 'Покрени поновну инспекцију',
  rsAddSiteAction: 'Додај верзију локације',
  rsReviseSiteAction: 'Ревидирај локацију',
  rsSubmitDecision: 'Поднеси одлуку',
  rsVetoAutoApproval: 'Стави вето на аутоматску процену',
  rsRenderReport: 'Генериши извештај',
  rsPreviewReport: 'Прегледај канонски извештај',
  rsReleaseReport: 'Објави извештај',
  rsWithdrawReport: 'Повуци извештај',
  rsRetryDelivery: 'Понови неуспелу испоруку',
  rsAcknowledgeEscalation: 'Потврди ескалацију',
  rsAgeBandEscalated: 'Ескалирано (31+ дана)',
  rsAgeBandRed: 'Црвено (15–30 дана)',
  rsAgeBandOrange: 'Наранџасто (10–14 дана)',
  rsAgeBandYellow: 'Жуто (1–9 дана)',
  rsAgeBandNormal: 'У року',
  rsAccessEmployerTitle: 'Приступ просторијама послодавца',
  rsAccessWorkplaceTitle: 'Приступ радном месту',
  rsAccessAccommodationTitle: 'Приступ смештају',
  rsFilterAllAgeBands: 'Све старосне групе',
  rsFilterAllCases: 'Сви предмети',
  rsFilterEmployerLinked: 'Верификовани послодавац повезан',
  rsFilterEmployerUnlinked: 'Ред неповезаних послодаваца',
  rsSeparateFromEmployersHint: '(одвојено од послодаваца у Србији)',
  rsUnlinkedEmployerChip: 'Неповезани послодавац',
  rsLinkEmployerAction: 'Повежи послодавца',

  // Super Admin
  adminOverviewTitle: 'Оперативни преглед Супер админа',
  adminOverviewSubtitle:
    'Серверски изведене оперативне метрике, ескалације, стање испоруке и регистри управљања.',
  adminMetricCases: 'Активни предмети',
  adminMetricTasks: 'Задаци на чекању',
  adminMetricEscalations: 'Отворене ескалације',
  adminMetricFailedDeliveries: 'Неуспеле испоруке',
  adminMetricPolicies: 'Активне верзије политика',
  adminStaffTitle: 'Особље и овлашћени приступ',
  adminStaffSubtitle:
    'Управљајте канцеларијским улогама особља уз обавезне разлоге и овлашћени опоравак представника компанија.',
  adminCorrectionsTitle: 'Контролисане корекције и поновно отварање',
  adminCorrectionsSubtitle:
    'Прегледајте дозвољене корекције поља уз проверу сажетка и серверски утицај пре потврде.',
  adminPoliciesTitle: 'Политике, радни календар, референце и садржај',
  adminPoliciesSubtitle:
    'Верзионисани циклус управљања синхронизован између платформи за грађане и администрацију.',
  adminAuditTitle: 'Дневник активности и ревизије',
  adminAuditSubtitle:
    'Ограничени редиговани записи ревизије само за читање. Записи ревизије се не могу мењати нити брисати.',
  adminCatalogueTitle: 'Каталог компоненти, API уговори и ADM матрица ревизије',
  adminCatalogueSubtitle:
    'Канонски MUI инвентар компоненти, појединачни FINAL R3 API уговори и праћење ADM-01–ADM-122.',

  // Common case labels
  labelVersion: 'Верзија захтева',
  labelSource: 'Извор',
  labelSubmittingCompany: 'Компанија подносилац (страна подносиоца)',
  labelVerifiedEmployer: 'Верификовани послодавац у Србији (одредиште)',
  labelNotApplicable: 'Није применљиво (појединац)',
  labelUnlinked: 'Неповезано — чека проверу регистра',
  sourceSelfService: 'Самостално',
  sourceBdAssisted: 'Уз подршку Бангладеша',
  sourceCompanyAssisted: 'Уз подршку компаније',
  routingDirect: 'Директна рута (подразумевано)',
  routingOptionalReview: 'Опциона рута прегледа',
  paidPaid: 'Плаћено',
  paidUnpaid: 'Неплаћено',
  paidPending: 'На чекању',
  paidFailed: 'Неуспешно',
  showPassword: 'Прикажи лозинку',
  hidePassword: 'Сакриј лозинку',
  loadingOptions: 'Учитавање опција…',
  unresolvedReferenceValue: 'сачувана вредност — неразрешена референца',
};
