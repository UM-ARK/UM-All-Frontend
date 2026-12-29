// 網站地址映射
import { Platform, TurboModuleRegistry } from 'react-native';

// 用適配API返回的圖片相對路徑
export const BASE_HOST = 'https://umall.one';
// API 請求的主機：web 端一律走空主機（同源相對路徑）。本地調試時由 metro.config.js 的代理把
// /api/* 轉發到所選後端；正式構建部署在 umall.one/webAPP/，與 /api/ 同源，瀏覽器不會觸發 CORS。
// 原生開發版的本機模式使用 8019，正式服務沿用 umall.one。
export const CAMPUS_SANDBOX =
    __DEV__ && Platform.OS !== 'web' && (
        process.env.EXPO_PUBLIC_CAMPUS_SANDBOX === '1' ||
        process.env.EXPO_PUBLIC_FEED_ENV === 'local' ||
        process.env.EXPO_PUBLIC_HARBOR_ENV === 'local'
    );
// 只接受私人網絡 IPv4，避免把本機登入資料帶到公網或 Expo tunnel。
function localHost() {
    const fallback = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
    if (!CAMPUS_SANDBOX) {
        return fallback;
    }
    const {isLanAddress} = require('./localNetwork');
    const override = process.env.EXPO_PUBLIC_LOCAL_HOST?.trim();
    if (isLanAddress(override)) {
        return override;
    }
    if (!require('expo-device').isDevice) {
        return fallback;
    }
    const source = TurboModuleRegistry?.get('SourceCode');
    const script = source?.getConstants?.()?.scriptURL || source?.scriptURL || '';
    const host = /^https?:\/\/([\d.]+)(?=[:/]|$)/i.exec(script)?.[1];
    if (isLanAddress(host)) {
        return host;
    }
    const launcherHost = process.env.EXPO_PUBLIC_METRO_LAN_HOST;
    return isLanAddress(launcherHost) ? launcherHost : fallback;
}
export const LOCAL_LOOPBACK_HOST = localHost();
const localAPIHost = `http://${LOCAL_LOOPBACK_HOST}:8019`;
const API_HOST = Platform.OS === 'web' ? '' : (CAMPUS_SANDBOX ? localAPIHost : BASE_HOST);

// 服務器基地址，其他分地址可以直接寫 '/bus'、'/login'。
export const BASE_URI = API_HOST + '/api/';
export const SANDBOX_BASE = localAPIHost + '/api/v2';
const localEventsBase = CAMPUS_SANDBOX ? SANDBOX_BASE : null;
export const LOCAL_FEED_URL = localEventsBase && localEventsBase + '/feed/recommended/';
// 正式校園推薦頁：手機端以 EXPO_PUBLIC_CAMPUS_FEED_ENABLED=1 開啟，Web 保持舊版。
// 沙盒必須為 null，令 EventPage 走 LOCAL_FEED_URL 並帶 harbor=local。
export const CAMPUS_FEED_URL =
    !CAMPUS_SANDBOX &&
    Platform.OS !== 'web' && process.env.EXPO_PUBLIC_CAMPUS_FEED_ENABLED === '1'
        ? API_HOST + '/api/v2/um-events/feed/recommended/'
        : null;
export const LOCAL_CLUB_ARCHIVE_URL = localEventsBase && localEventsBase + '/feed/club-archive/';
export const LOCAL_AGENDA_URL = localEventsBase && localEventsBase + '/um-events/agenda/';
// Scheduling API 專用 base（不可拼接以 /api/ 結尾的 BASE_URI）
export const SCHEDULING_BASE_URI = API_HOST + '/api/v2';
export const CAMPUS_MAP_BASE = SCHEDULING_BASE_URI + '/campus-map/';
export const UM_EVENTS_API_BASE = SCHEDULING_BASE_URI + '/um-events';
export const HARBOR_PUSH_URL = SCHEDULING_BASE_URI + '/push/harbor';

export const UM_BUS_LIVE = API_HOST + '/api/v2/bus/live';
export const UM_BUS_STATS = API_HOST + '/api/v2/bus/stats';

export const ARK_APP_LINK = BASE_HOST + '/app';

export function ARK_COURSE_SHARE_URL(courseCode) {
    return ARK_APP_LINK + `/course/${encodeURIComponent(courseCode)}`;
}

export function ARK_CLUB_SHARE_URL(clubNum) {
    return ARK_APP_LINK + `/club/${encodeURIComponent(clubNum)}`;
}

export function ARK_EVENT_SHARE_URL(eventId) {
    return ARK_APP_LINK + `/event/${encodeURIComponent(eventId)}`;
}

export function ARK_UM_EVENT_SHARE_URL(arkEventId) {
    return ARK_APP_LINK + `/um/event/${encodeURIComponent(arkEventId)}`;
}

export function ARK_UM_NEWS_SHARE_URL(newsId) {
    return ARK_APP_LINK + `/um/news/${encodeURIComponent(newsId)}`;
}

export function ARK_UM_BULLETIN_SHARE_URL(bulletinId) {
    return ARK_APP_LINK + `/um/bulletin/${encodeURIComponent(bulletinId)}`;
}

export function ARK_HARBOR_TOPIC_SHARE_URL(topicId, postNumber) {
    const topicPath = ARK_APP_LINK +
        `/harbor/topic/${encodeURIComponent(topicId)}`;
    return postNumber
        ? `${topicPath}/${encodeURIComponent(postNumber)}`
        : topicPath;
}

export const APPSTORE_URL = 'https://apps.apple.com/app/id1636670554';
export const PLAYSTORE_URL = 'https://play.google.com/store/apps/details?id=one.umall';
export const GITHUB_RELEASE_URL = 'https://github.com/UM-ARK/UM-All-Frontend/releases/latest';

export const MAIL = 'umacark@gmail.com';

export const GITHUB_PAGE = 'https://github.com/UM-ARK';

export const GITHUB_DONATE = 'https://github.com/UM-ARK/Donate';

export const GITHUB_FRONT_BASE = 'https://github.com/UM-ARK/UM-All-Frontend/';

export const GITHUB_UPDATE_PLAN = GITHUB_FRONT_BASE + 'issues';

export const GITHUB_ACTIVITY = GITHUB_FRONT_BASE + 'activity';

export const MARKDOWN_BASIC_SYNTAX_URL = 'https://markdown.com.cn/basic-syntax/headings.html';

// 組織賬號登入
export const ARK_WEB_CLUB_SIGNIN = BASE_HOST + '/clubsignin';

// 只讓開發版透過 .env.local 切換至本機沙盒，發行版固定使用正式站。
export const ARK_HARBOR_LOCAL =
    CAMPUS_SANDBOX || (__DEV__ && process.env.EXPO_PUBLIC_HARBOR_ENV === 'local');
// 活動話題 ID 和用戶憑證只可在同一環境使用。
export const UM_EVENT_DISCUSSION_ENV_MISMATCH =
    ARK_HARBOR_LOCAL !== Boolean(localEventsBase);
// 登入前只取公開文件，與需要 Harbor 憑證的確認服務分開。
export const PUBLIC_HARBOR_POLICIES_URI = API_HOST + '/api/v2/policies';
const policySite = CAMPUS_SANDBOX ? `http://${LOCAL_LOOPBACK_HOST}:3080` : BASE_HOST;
export const HARBOR_POLICY_LINKS = {
    terms: policySite + '/terms',
    privacy: policySite + '/privacy',
    community: policySite + '/guidelines',
};
// 正式版與沙盒均啟用帳號確認，僅在 Harbor 與政策服務屬同一環境時傳送憑證。
export const HARBOR_POLICIES_URI =
    Platform.OS !== 'web' && !UM_EVENT_DISCUSSION_ENV_MISMATCH
        ? PUBLIC_HARBOR_POLICIES_URI
        : null;
const harborHost = ARK_HARBOR_LOCAL ? 'localhost' : 'harbor.umall.one';
export const ARK_HARBOR = ARK_HARBOR_LOCAL
    ? `http://${LOCAL_LOOPBACK_HOST}:4200`
    : 'https://harbor.umall.one';
export const ARK_HARBOR_ASSET_HOST = 'https://assert.umall.one';
export const ARK_HARBOR_LOGIN = ARK_HARBOR + '/login';
export const ARK_HARBOR_TOP = ARK_HARBOR + '/top.json';
export const ARK_HARBOR_LATEST = ARK_HARBOR + '/latest.json';
export const ARK_HARBOR_TOPIC = ARK_HARBOR + '/t/topic/';
export const ARK_HARBOR_NEW_TOPIC = ARK_HARBOR + '/new-topic';

export function ARK_HARBOR_TOPIC_URL(topicId, postNumber) {
    const topicPath = `${ARK_HARBOR_TOPIC}${encodeURIComponent(topicId)}`;
    return postNumber
        ? `${topicPath}/${encodeURIComponent(postNumber)}`
        : topicPath;
}

export function ARK_HARBOR_TOPIC_JSON(topicId) {
    return ARK_HARBOR + `/t/${encodeURIComponent(topicId)}.json`;
}

export function ARK_HARBOR_TOPIC_POSTS(topicId) {
    return ARK_HARBOR + `/t/${encodeURIComponent(topicId)}/posts.json`;
}

const LOCAL_HARBOR_ORIGIN_RE =
    /^(https?:\/\/)(?:localhost|127\.0\.0\.1|10\.0\.2\.2)(?=:4200|\/|$)/i;

export function ARK_HARBOR_ABSOLUTE_URL(url) {
    if (!url || typeof url !== 'string') {
        return '';
    }
    let resolved;
    if (url.startsWith('#') || /^[a-z][a-z0-9+.-]*:/i.test(url)) {
        resolved = url;
    } else if (url.startsWith('//')) {
        // 協定相對網址沿用 Harbor 本體的 scheme。
        // 本機沙盒是 http，硬轉 https 會讓列表配圖載入失敗。
        const scheme = ARK_HARBOR.startsWith('http://') ? 'http:' : 'https:';
        resolved = scheme + url;
    } else {
        resolved = ARK_HARBOR + (url.startsWith('/') ? url : `/${url}`);
    }
    return ARK_HARBOR_LOCAL
        ? resolved.replace(LOCAL_HARBOR_ORIGIN_RE, `$1${LOCAL_LOOPBACK_HOST}`)
        : resolved;
}

export function ARK_HARBOR_UPLOAD_URL(url) {
    const absoluteUrl = ARK_HARBOR_ABSOLUTE_URL(url);
    const r2ObjectPath = absoluteUrl.match(
        /^https?:\/\/[^/]+\.r2\.cloudflarestorage\.com(\/.*)$/i,
    );
    return r2ObjectPath
        ? ARK_HARBOR_ASSET_HOST + r2ObjectPath[1]
        : absoluteUrl;
}

// Harbor 頭像統一解析尺寸，讓 expo-image 跨頁共用磁碟快取
export const ARK_HARBOR_AVATAR_SIZE = 96;

export function ARK_HARBOR_AVATAR_TEMPLATE(
    avatarTemplate,
    size = ARK_HARBOR_AVATAR_SIZE,
) {
    if (!avatarTemplate || typeof avatarTemplate !== 'string') {
        return '';
    }
    return ARK_HARBOR_ABSOLUTE_URL(
        avatarTemplate.replace('{size}', String(size)),
    );
}

export function ARK_HARBOR_AVATAR(username, size = ARK_HARBOR_AVATAR_SIZE) {
    if (!username || typeof username !== 'string') {
        return '';
    }
    const safeUsername = username.trim();
    if (!safeUsername) {
        return '';
    }
    return (
        ARK_HARBOR +
        `/user_avatar/${harborHost}/${encodeURIComponent(safeUsername)}/${size}/1.png`
    );
}

// Discourse 標準 emoji 路徑；name 為 shortcode（如 heart、+1），不含冒號
export function ARK_HARBOR_EMOJI_URL(name, emojiSet = 'twitter') {
    if (!name || typeof name !== 'string') {
        return '';
    }
    const emojiName = name.replace(/^:|:$/g, '').trim();
    if (!emojiName) {
        return '';
    }
    return (
        ARK_HARBOR +
        `/images/emoji/${encodeURIComponent(emojiSet)}/` +
        `${encodeURIComponent(emojiName)}.png`
    );
}

/** Harbor「反饋」分類（/c/site-feedback/2） */
export const ARK_HARBOR_FEEDBACK_CATEGORY_ID = 2;
export const ARK_HARBOR_FEEDBACK_CATEGORY_SLUG = 'site-feedback';
export const ARK_HARBOR_FEEDBACK =
    ARK_HARBOR +
    `/c/${ARK_HARBOR_FEEDBACK_CATEGORY_SLUG}/${ARK_HARBOR_FEEDBACK_CATEGORY_ID}`;

export const ARK_WIKI = 'https://wiki.umall.one';

export const ARK_WIKI_API = ARK_WIKI + '/api.php';

export const ARK_WIKI_REST = ARK_WIKI + '/rest.php/v1';

export const ARK_WIKI_SEARCH = ARK_WIKI + '/wiki/Special:Search?search=';

export const ARK_WIKI_ABOUT_ARK = ARK_WIKI + '/wiki/ARK_ALL';

export const ARK_WIKI_PAGE = ARK_WIKI + '/wiki/';

export const ARK_WIKI_RANDOM_PAGE = ARK_WIKI + '/wiki/Special:Random';

export const ARK_WIKI_RANDOM_TITLE = ARK_WIKI + '/api.php?action=query&format=json&list=random&rnlimit=1&rnnamespace=0';

export const ARK_WIKI_DONATE_RANK = ARK_WIKI + '/wiki/ARK%E6%8D%90%E8%B4%88%E6%A6%9C#%E6%8D%90%E8%B4%88%E6%A6%9C';

export const OFFICIAL_COURSE_SEARCH = 'https://isw.um.edu.mo/siwci/faces/courseDetailUG?courseCode=';
export const OFFICIAL_COURSE_SEARCH_PG = 'https://isw.um.edu.mo/siwci/faces/courseDetailPG?courseCode=';

/** 官方課程詳情頁；本科 courseDetailUG，研究生 courseDetailPG。 */
export function getOfficialCourseSearchUrl(courseCode, isPostgraduate = false) {
    const base = isPostgraduate ? OFFICIAL_COURSE_SEARCH_PG : OFFICIAL_COURSE_SEARCH;
    return base + courseCode;
}

export const COURSE_API_CF_WORKERS = 'https://course-api.umall.one';
export const HISTORICAL_COURSE_API_BASE = CAMPUS_SANDBOX
    ? `http://${LOCAL_LOOPBACK_HOST}:8787`
    : COURSE_API_CF_WORKERS;
export const COURSE_OFFERINGS_API = `${COURSE_API_CF_WORKERS}/v2/course-offerings`;
export const IMPORTANT_DATES_API = `${COURSE_API_CF_WORKERS}/v2/important-dates`;

export function addHost(itm) {
    if (itm.length > 0) {
        return BASE_HOST + itm;
    } else {
        return itm;
    }
}

export const GET = {
    // 獲取APP info
    APP_INFO: 'get_appInfo/',
    // 社團登錄
    CLUB_SIGN_IN: 'club_signin/',

    // 獲取所有社團info
    CLUB_INFO_ALL: 'get_club_info/all',
    // 按club num獲取社團info
    CLUB_INFO_NUM: 'get_club_info/club_num/?club_num=',

    // 獲取所有活動
    EVENT_INFO_ALL: 'get_activity/all',
    EVENT_PREVIEW: 'activity-preview/',
    // 按Club num獲取活動列表
    EVENT_INFO_CLUB_NUM: 'get_activity/club_num/?club_num=',
    EVENT_INFO_CLUB_NUM_P: 'get_activity/club_num/',
    // 按活動id獲取活動列表
    EVENT_INFO_EVENT_ID: 'get_activity/id/?id=',

    // 獲取follow的活動
    FOLLOW_EVENT: 'get_follow_activity/',
    // 獲取follow的社團
    FOLLOW_CLUB: 'get_follow_club/',

    // 獲取公告
    NOTICE: 'get_notice/',
    NOTICE_MODE: {
        event: 'activity/',
        club: 'club/',
        all: 'all/',
    },
};

export const CLUB_DIRECTORY_URL = localEventsBase
    ? localEventsBase + '/get_club_info/all'
    : BASE_URI + GET.CLUB_INFO_ALL;

export const POST = {
    // 學生登錄
    STD_LOGIN: 'student_signin/',
    // 修改社團info
    CLUB_EDIT_INFO: 'edit_club_info/',
    // 創建活動
    EVENT_CREATE: 'create_activity/',
    // 修改活動info
    EVENT_EDIT: 'edit_activity/',
    // 刪除活動
    EVENT_DEL: 'delete_activity/',

    // 學生add follow活動
    ADD_FOLLOW_EVENT: 'student_add_follow_activity/',
    // del follow活動
    DEL_FOLLOW_EVENT: 'student_del_follow_activity/',
    // add follow組織
    ADD_FOLLOW_CLUB: 'student_add_follow_club/',
    // del follow組織
    DEL_FOLLOW_CLUB: 'student_del_follow_club/',

    // 新增公告
    NOTICE_CREATE: 'create_notice/',
};

export const ARK_LETTER_IMG = 'https://umall.one/static/ark_letter.png';
export const UMALL_LOGO = 'https://umall.one/static/logo.png';

// 用戶協議
export const USER_AGREE = 'https://umall.one/user_agreement.html';
// 常見問題
export const USUAL_Q = 'https://umall.one/qa';

// Webview 服務
// 選咩課
export const WHAT_2_REG = 'https://umeh.top';
// 澳大討論區
export const UM_WHOLE = 'https://umbbs.xyz';

// 選咩課API
export const UMEH_URI = 'https://mpserver.umeh.top/';
export const UMEH_API = {
    GET: {
        // 根據課程編號返回信息
        COURSE_INFO: 'course_info?New_code=',
        COURSE_COMMENT: {
            CODE: 'comment_info/?New_code=',
            PROF: '&prof_name=',
        },
        // 字母全大寫
        PROF: 'prof_info?name=',
        // 模糊搜索
        // FUZZY: "fuzzy_search?text=Test&type=course/prof/title",
        FUZZY: 'fuzzy_search?text=',
        // 返回統計數據
        STAT: 'get_stat',
    },
    POST: {
        SUBMIT_COMMENT: 'submit_comment/',
    },
};

// 澳大開放數據平台
export const UM_OPEN_DATA = 'https://data.um.edu.mo';

// 澳大 Webview
// 澳大 - 環校巴士報站
export const UM_BUS_LOOP_ZH = 'https://campusloop.cmdo.um.edu.mo/zh_TW/busstopinfo';
export const UM_BUS_LOOP_EN = 'https://campusloop.cmdo.um.edu.mo/en_US/busstopinfo';
// 澳大 - 環校穿梭巴士服務說明（CMDO）
export const UM_BUS_LOOP_SERVICE =
    'https://sfs.cmdo.um.edu.mo/our-services/transport-services/campus-loop-shuttle-service/';
// 澳大 - 校曆
export const UM_CALENDAR =
    'https://reg.um.edu.mo/university-almanac/?lang=zh-hant';
// 澳大 - 校園地圖
export const UM_MAP = 'https://maps.um.edu.mo';
export const UM_MAP_DIRECTIONS = 'https://map.um.edu.mo/directions?profile=pedestrian&wps=';
// 澳大 - 課室佔用
export const UM_CLASSROOM_MAP = 'https://isw.um.edu.mo/umclassroom';
// 澳大 - 資源借用 Resource Booking System，例如E6房間
export const UM_RBS = 'https://isw.um.edu.mo/umresource/schedule.php';
// 澳大 - 公共電腦室使用情況
export const UM_COMPUTER_ROOM = 'https://computerroom.icto.um.edu.mo';
// 澳大 - 儲物箱租借
export const UM_LOCKER =
    'https://isw.um.edu.mo/lockerRental/zh_TW/student/myagreement';
// 澳大 - 維修預約，例如書院房間傢私維修等
export const UM_CMMS = 'https://cmms.um.edu.mo';
// 澳大 - 體育場所預約
export const UM_SPORT_BOOKING = 'https://isw.um.edu.mo/cdweb/pages/booking';
// 澳大 - 健身房使用人數
export const UM_FITNESS_ROOM_USAGE = 'https://isw.um.edu.mo/cdweb/pages/fitnessRoomUsage';
// 澳大 - 圖書館
export const UM_LIBRARY = 'https://library.um.edu.mo';
// 澳大 - UM Pass
export const UM_PASS = 'https://umpass.um.edu.mo';
// 澳大 - 好意見計劃
export const UM_COMMENTS = 'https://isw.um.edu.mo/suggestion/index.html#/suggestion-list';
// 澳大 - UM Portal
export const UM_PORTAL = 'https://myum.um.edu.mo';
// 澳大 - 學生電子公告
export const UM_BULLETIN = 'https://e-bulletin.um.edu.mo/';
// 澳大 - 找書
export const UM_FIND_BOOKS = 'https://umlibrary.primo.exlibrisgroup.com/discovery/login?vid=853UOM_INST:umlibrary';
// 澳大 - 圖書館預約
export const UM_LIB_BOOK = 'https://lib-booking.library.um.edu.mo/';
// 澳大 - 學生打印
export const UM_PRINT = 'https://followyouprint.icto.um.edu.mo/websubmit/';
// 澳大 - 打印餘額
export const UM_PRINT_BALANCE = 'https://followyouprint.icto.um.edu.mo/adminportal';
// 澳大 - 圖書館資源佔用
export const UM_LIB_USING = 'https://library.um.edu.mo/lib_services/IT_services_cn';

// 學業發展分類
// 澳大 - UM Moodle
export const UM_Moodle = 'https://ummoodle.um.edu.mo/login/';
// 澳大 - UM ISW
export const UM_ISW = 'https://isw.um.edu.mo/siweb/faces/login.jspx';
export const UM_ISW_NEW = 'https://isw.um.edu.mo/siapp';
// 澳大 - UM 預選課
export const UM_PRE_ENROLMENT = 'https://isw.um.edu.mo/sipeweb/';
// 澳大 - UM 選課模擬系統
export const UM_COURSE_SIMU = 'https://kchomacau.github.io/timetable';
// 澳大 - UM Add/Drop
export const UM_ADD_DROP = 'https://isw.um.edu.mo/siwad';
// 澳大 - UM 全人發展
export const UM_WHOLE_PERSON =
    'https://isw.um.edu.mo/wp/faces/app/stud/MyRecord.jspx';
// 澳大 - 交流項目
export const UM_EXCHANGE = 'https://isw.um.edu.mo/seas';
// 澳大 - 獎學金
export const UM_SCHOLARSHIP =
    'https://sds.sao.um.edu.mo/whole-person-nurturing/scholarship-and-awards/?lang=zh-hant';
// 澳大 - 證明文件
export const UM_DOCUMENTS = 'https://isw.um.edu.mo/siaod';
// 澳大 - 論文時間安排計劃
export const UM_PAPER_PLAN = 'http://library2.um.edu.mo/html/services/reference/a_cal/index_wo_layout.php';
// 澳大 - 預選課Excel表格
export const UM_PRE_ENROLMENT_EXCEL = 'https://reg.um.edu.mo/current-students/enrolment-and-examinations/course-enrolment/pre-enrolment/?lang=zh-hant';
// 澳大 - 重要日期
export const UM_IMPORTANT_DATE = 'https://reg.um.edu.mo/current-students/important-dates/?lang=zh-hant';

// 澳大 - 失物認領
export const UM_LOST_FOUND = 'https://lostandfound.cmdo.um.edu.mo';
// 澳大 - 泊車月票
export const UM_PARK_APPLY = 'https://isw.um.edu.mo/parkmpapp/application';
// 澳大 - 職位空缺系統
export const UM_JOB_SYSTEM = 'https://isw.um.edu.mo/umsjv/zh_TW';
// 澳大 - 書院餐單
export const UM_RC_MENU = 'https://rc.um.edu.mo/rcmenu/';

// 書院 - 職位空缺系統
export const CO_EPORTFOLIO = 'https://eportfolio.um.edu.mo';
// 書院 - 曹光彪
export const CO_CKPC = 'https://ckpc.rc.um.edu.mo';
// 書院 - 鄭裕彤
export const CO_CYTC = 'https://cytc.rc.um.edu.mo';
// 書院 - 張昆侖
export const CO_CKLC = 'https://cklc.rc.um.edu.mo';
// 書院 - 蔡繼有
export const CO_CKYC = 'https://ckyc.rc.um.edu.mo';
// 書院 - 霍英東
export const CO_HFPJC = 'https://hfpjc.rc.um.edu.mo';
// 書院 - 呂誌和
export const CO_LCWC = 'https://lcwc.rc.um.edu.mo';
// 書院 - 馬萬祺羅柏心
export const CO_MLC = 'https://mlc.rc.um.edu.mo';
// 書院 - 滿珍
export const CO_MCMC = 'https://mcmc.rc.um.edu.mo';
// 書院 - 邵邦
export const CO_SPC = 'https://spc.rc.um.edu.mo';
// 書院 - 何鴻燊
export const CO_SHEAC = 'https://sheac.rc.um.edu.mo';

// 學校行政 - 官網
export const OF_BASE = 'https://www.um.edu.mo';

// 迎新推薦 - 官網圖文包
export const NEW_INFOG = 'https://reg.um.edu.mo/infographic/?lang=zh-hant';
// 生存指南
export const NEW_SCZN = 'https://mp.weixin.qq.com/mp/appmsgalbum?action=getalbum&album_id=1463637399816323072';
// 內地生指南
export const NEW_MAINLAND = 'https://mp.weixin.qq.com/mp/appmsgalbum?action=getalbum&album_id=2476350502922977281';
// 防詐騙
export const SCAME = 'https://sds.sao.um.edu.mo/projects/judicial-police-notes/?lang=zh-hant';
// 新生註冊
export const NEW_REG = 'https://reg.um.edu.mo/admissions/registration/?lang=zh-hant';
// 校友會
export const UM_ALUMNI = 'https://ado.um.edu.mo/alumni-community/alumni-associations/?lang=zh-hant';
// 書院大全
export const UM_RC = 'https://ado.um.edu.mo/rc/?lang=zh-hant';

// 澳大 - 組織架構
export const UM_ORG = UM_EVENTS_API_BASE + '/organizations/';

// 飯堂排隊
export const CANTEEN_QUEUE = 'https://queue.umall.one/';
