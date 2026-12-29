import { Platform } from 'react-native';
import {
    UM_MAP,
    UM_RBS,
    UM_COMPUTER_ROOM,
    UM_SPORT_BOOKING,
    UM_FITNESS_ROOM_USAGE,
    UM_CMMS,
    UM_LOCKER,
    UM_PORTAL,
    UM_CALENDAR,
    UM_Moodle,
    UM_PRE_ENROLMENT,
    UM_ADD_DROP,
    UM_WHOLE_PERSON,
    UM_EXCHANGE,
    UM_SCHOLARSHIP,
    UM_PARK_APPLY,
    UM_JOB_SYSTEM,
    UM_CLASSROOM_MAP,
    UM_PASS,
    UM_LIBRARY,
    UM_ISW,
    UM_ISW_NEW,
    NEW_INFOG,
    UM_DOCUMENTS,
    NEW_SCZN,
    NEW_MAINLAND,
    UM_COMMENTS,
    UM_PRE_ENROLMENT_EXCEL,
    UM_IMPORTANT_DATE,
    UM_BULLETIN,
    UM_RC_MENU,
    UM_LOST_FOUND,
    UM_FIND_BOOKS,
    UM_LIB_BOOK,
    UM_PRINT,
    UM_PRINT_BALANCE,
    SCAME,
    NEW_REG,
    UM_LIB_USING,
    // UM_PAPER_PLAN,
    UM_RC,
    UM_ALUMNI,
    ARK_HARBOR,
    CANTEEN_QUEUE,
    WHAT_2_REG,
} from '../../../utils/pathMap';

export const getFunctionArr = (t) => [
    {
        title: t('出行', { ns: 'features' }),
        iconTone: 'live',
        searchCategoryAlias: t('校園資訊', { ns: 'features' }),
        fn: [
            {
                phosphorIcon: 'bus',
                fn_name: t('校園巴士', { ns: 'features' }),
                needLogin: false,
                go_where: 'Bus', // a function
                describe: t('查看校巴到站情況', { ns: 'features' }),
                key_name: '校園巴士',
                keywords: 'Bus, Shuttle, Transport, Loop, Campus, 巴士, 校巴, 接駁, 交通, 到站, 班次, 環校, 校園',
            },
            {
                phosphorIcon: 'map',
                iconTone: 'core',
                fn_name: t('校園地圖', { ns: 'features' }),
                needLogin: false,
                go_where: Platform.OS === 'web' ? 'Webview' : 'CampusMap',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_MAP,
                    title: 'UM 校園地圖',
                    // 標題顏色，默認為black.main
                    text_color: '#002c55',
                    // 標題背景顏色，默認為bg_color
                    bg_color_diy: '#fff',
                    // 狀態欄字體是否黑色，默認true
                    // isBarStyleBlack: false,
                    // 地圖適合全螢幕瀏覽；其餘連結預設仍走 Modal
                    mode: 'fullScreen',
                },
                describe: t('查看澳大校園地圖', { ns: 'features' }),
                key_name: '校園地圖',
                keywords: 'Campus Map, Map, Navigation, Location, 地圖, 導航, 位置, 建築, 教學樓',
            },
            {
                phosphorIcon: 'parking',
                fn_name: t('車位', { ns: 'features' }),
                needLogin: false,
                go_where: 'CarPark', // a function
                describe: t('查看當前澳大停車場剩餘車位', { ns: 'features' }),
                key_name: '車位',
                keywords: 'Parking, Car Park, Parking Lot, Available Spaces, 車位, 停車, 泊車, 車場, 剩餘',
            },
            {
                phosphorIcon: 'ticket',
                iconTone: 'life',
                searchCategoryAlias: t('預約服務', { ns: 'features' }),
                fn_name: t('泊車月票', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_PARK_APPLY,
                    title: '泊車月票系統',
                    // 標題顏色，默認為black.main
                    text_color: '#fff',
                    // 標題背景顏色，默認為bg_color
                    bg_color_diy: '#005f96',
                    // 狀態欄字體是否黑色，默認true
                    isBarStyleBlack: false,
                },
                describe: t('申請澳大的停車月票', { ns: 'features' }),
                key_name: '泊車月票',
                keywords: 'Parking Pass, Monthly Parking, Parking Application, 月票, 停車, 泊車, 申請',
            },
        ],
    },
    {
        title: t('餐飲', { ns: 'features' }),
        iconTone: 'life',
        searchCategoryAlias: t('校園資訊', { ns: 'features' }),
        fn: [
            {
                phosphorIcon: 'utensils',
                fn_name: t('飯堂排隊', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: CANTEEN_QUEUE,
                    title: '飯堂排隊人數',
                    bg_color_diy: '#fff',
                },
                describe: t('查看LCWC W22飯堂當前排隊人數', { ns: 'features' }),
                key_name: '飯堂排隊',
                keywords: 'Canteen Queue, Dining Hall, LCWC, W22, 飯堂, 排隊, 人數, 食堂, 餐廳, 統計',
            },
            {
                phosphorIcon: 'burger',
                fn_name: t('書院餐單', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: UM_RC_MENU,
                    title: '書院餐單',
                },
                describe: t('查看澳大書院菜單', { ns: 'features' }),
                key_name: '書院餐單',
                keywords: 'Residential College Menu, Dining, Food, Meal, 餐單, 菜單, 飲食, 食堂, 書院',
            },
            {
                phosphorIcon: 'clock',
                iconTone: 'core',
                fn_name: t('幹飯時間', { ns: 'features' }),
                needLogin: false,
                go_where: 'EatingSchedule',
                describe: t('查看上、下課高峰及各建築物的 Section 分布', { ns: 'features' }),
                key_name: '幹飯時間',
                keywords: 'Eating Schedule, Class Time, Commute, Canteen, Section, 幹飯, 乾飯, 上課, 下課, 通勤, 人流, 排隊',
            },
        ],
    },
    {
        title: t('學習空間', { ns: 'features' }),
        iconTone: 'live',
        searchCategoryAlias: t('校園資訊', { ns: 'features' }),
        fn: [
            {
                phosphorIcon: 'projector-screen',
                fn_name: t('課室佔用', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_CLASSROOM_MAP,
                    title: 'UM 課室佔用 & 使用情況',
                    // 標題顏色，默認為black.main
                    text_color: '#fff',
                    // 標題背景顏色，默認為bg_color
                    bg_color_diy: '#005f96',
                    // 狀態欄字體是否黑色，默認true
                    isBarStyleBlack: false,
                },
                describe: t('查看當前各課室佔用情況', { ns: 'features' }),
                key_name: '課室佔用',
                keywords: 'Classroom, Occupancy, Availability, Room, 課室, 教室, 空房, 使用情況, 空閒',
            },
            {
                phosphorIcon: 'desktop',
                iconTone: 'core',
                fn_name: t('E6電腦', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_COMPUTER_ROOM,
                    title: '電腦室使用情況',
                    // 標題顏色，默認為black.main
                    // text_color: '#989898',
                    // 標題背景顏色，默認為bg_color
                    bg_color_diy: '#f8f9fa',
                    // 狀態欄字體是否黑色，默認true
                    // isBarStyleBlack: false,
                },
                describe: t('查看E6電腦室使用情況', { ns: 'features' }),
                key_name: 'E6電腦',
                keywords: 'Computer, Computer Room, E6, Lab, 電腦, 電腦室, 機房, 實驗室',
            },
            {
                phosphorIcon: 'book-open',
                iconTone: 'core',
                fn_name: t('圖書館', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_LIBRARY,
                    title: 'UM 圖書館',
                    // 標題顏色，默認為black.main
                    text_color: '#010101',
                    // 標題背景顏色，默認為bg_color
                    // bg_color_diy: '#005f96',
                    // 狀態欄字體是否黑色，默認true
                    // isBarStyleBlack: false,
                },
                describe: t('直接前往圖書館主頁，能查看圖書館人數和搜索資源等', { ns: 'features' }),
                key_name: '圖書館',
                keywords: 'Library, Books, Resources, Search, 圖書館, 書, 藏書, 資源, 人數',
            },
            {
                phosphorIcon: 'calendar-check',
                searchCategoryAlias: t('預約服務', { ns: 'features' }),
                fn_name: t('Lib房間', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_LIB_BOOK,
                    title: 'Lib房間',
                },
                describe: t('預約圖書館房間', { ns: 'features' }),
                key_name: 'Lib房間',
                keywords: 'Library Room, Room Booking, Study Room, 圖書館, 房間, 預約, 讀書室',
            },
        ],
    },
    {
        title: t('學業與選課', { ns: 'features' }),
        iconTone: 'core',
        searchCategoryAlias: t('課業發展', { ns: 'features' }),
        fn: [
            {
                phosphorIcon: 'graduation-cap',
                fn_name: 'Moodle',
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_Moodle,
                    title: 'UM Moodle',
                    // 標題顏色，默認為black.main
                    text_color: '#fff',
                    // 標題背景顏色，默認為bg_color
                    bg_color_diy: '#1278d1',
                    // 狀態欄字體是否黑色，默認true
                    isBarStyleBlack: false,
                },
                describe: t('UM Moodle，不想錯過DDL就要常看，可以把TimeLine板塊移動到最上方', { ns: 'features' }),
                key_name: 'Moodle',
                keywords: 'Moodle, LMS, Learning, Course, Assignment, Deadline, 學習平台, 課程, 作業, 截止, DDL',
            },
            {
                phosphorIcon: 'app-window',
                fn_name: 'ISW',
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_ISW,
                    title: 'UM ISW',
                },
                describe: t('舊版 ISW 只限連接澳大內網後登入。校外請用 New ISW。', { ns: 'features' }),
                key_name: 'ISW',
                keywords: 'ISW, Student Information Web, Grades, Timetable, Payment, 學生系統, 成績, 課表, 繳費',
            },
            {
                phosphorIcon: 'sparkles',
                iconTone: 'live',
                fn_name: 'New ISW',
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_ISW_NEW,
                    title: 'UM ISW',
                },
                describe: t('校內外均可登入，查看課表及修讀計劃。', { ns: 'features' }),
                key_name: 'New ISW',
                keywords: 'New ISW, Student Information Web, SIApp, 新版, 學生系統',
            },
            {
                phosphorIcon: 'search-sparkle',
                fn_name: t('選咩課', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: WHAT_2_REG,
                    title: '澳大選咩課',
                    // 標題顏色，默認為black.main
                    text_color: '#fff',
                    // 標題背景顏色，默認為bg_color
                    bg_color_diy: '#1e558c',
                    // 狀態欄字體是否黑色，默認true
                    isBarStyleBlack: false,
                },
                describe: t('選咩課，UM Helper開發的課程評論網站', { ns: 'features' }),
                key_name: '選咩課',
                keywords: 'What2Reg, Course Review, Course Rating, UM Helper, 課程評論, 評分, 教授評價, 選課',
            },
            {
                phosphorIcon: 'kanban',
                fn_name: t('課表模擬', { ns: 'features' }),
                needLogin: false,
                go_where: 'CourseTab',
                describe: t('ARK課表模擬功能，選課時不用再對著Excel自己慢慢找啦！', { ns: 'features' }),
                key_name: '課表模擬',
                keywords: 'Timetable Simulation, Course Schedule, Planning, 課表, 時間表, 模擬, 選課, 規劃',
            },
            {
                phosphorIcon: 'clipboard-check',
                iconTone: 'live',
                fn_name: t('預選課', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_PRE_ENROLMENT,
                    title: '預選課(建議在電腦操作)',
                },
                describe: t('預選課網站入口，一般在學期結尾進行', { ns: 'features' }),
                key_name: '預選課',
                keywords: 'Pre-Enrolment, Course Registration, Pre-Registration, 預選, 選課, 課程註冊',
            },
            {
                phosphorIcon: 'file-spreadsheet',
                fn_name: t('預選表格', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_PRE_ENROLMENT_EXCEL,
                    title: '預選課(建議在電腦操作)',
                },
                describe: t('進入澳大的預選表格、開課時間表的發佈頁', { ns: 'features' }),
                key_name: '預選表格',
                keywords: 'Pre-Enrolment Excel, Course Table, Timetable, AddDrop, SharePoint, 預選課, 表格, 開課, 時間表, Excel',
            },
            {
                phosphorIcon: 'arrow-left-right',
                iconTone: 'alert',
                fn_name: 'Add Drop',
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_ADD_DROP,
                    title: '增補選(建議在電腦操作)',
                },
                describe: t('Add Drop課的入口，在學期開始前', { ns: 'features' }),
                key_name: 'Add Drop',
                keywords: 'Add Drop, Course Add Drop, Enrolment, 增補選, 加退選, 選課',
            },
            {
                phosphorIcon: 'calendar',
                searchCategoryAlias: t('校園資訊', { ns: 'features' }),
                fn_name: t('校曆', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_CALENDAR,
                    title: 'UM 校曆',
                    // 標題顏色，默認為black.main
                    text_color: '#002c55',
                    // 標題背景顏色，默認為bg_color
                    bg_color_diy: '#fff',
                    // 狀態欄字體是否黑色，默認true
                    // isBarStyleBlack: false,
                },
                describe: t('查看澳大校曆發佈頁', { ns: 'features' }),
                key_name: '校曆',
                keywords: 'Calendar, Academic Calendar, Schedule, 校曆, 學年, 日程, 假期, 學期',
            },
            {
                phosphorIcon: 'alarm-clock',
                iconTone: 'alert',
                fn_name: t('重要日期', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: UM_IMPORTANT_DATE,
                    title: '重要日期',
                },
                describe: t('查看澳大本學年的重要日期，包括預選課、增補選、考試等重要時間點', { ns: 'features' }),
                key_name: '重要日期',
                keywords: 'Important Dates, Academic Calendar, Deadline, Add Drop, 日期, 考試, 選課, 截止, 學年, 學期開始, 復學, 學分增修, 預選科目, 增選, 退選, 退修, 豁免修讀語言, 免修, 轉修, 退修副修, 期末, 成績表, 補考, 暑期研究項目, 夏季學期',
            },
            {
                phosphorIcon: 'award',
                iconTone: 'life',
                fn_name: t('全人發展', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_WHOLE_PERSON,
                    title: '全人發展',
                },
                describe: t('全人發展計劃的入口，拿到夠多的分數還有獎品', { ns: 'features' }),
                key_name: '全人發展',
                keywords: 'Whole Person Development, WP, Activities, 全人, 發展, 活動, 積分',
            },
            {
                phosphorIcon: 'globe',
                iconTone: 'live',
                fn_name: t('交流', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_EXCHANGE,
                    title: 'UM 交流機會申請',
                },
                describe: t('申請澳大的出外交流項目', { ns: 'features' }),
                key_name: '交流',
                keywords: 'Exchange, Study Abroad, International, 交流, 留學, 出國, 國際',
            },
            {
                phosphorIcon: 'trophy',
                iconTone: 'life',
                fn_name: t('獎學金', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_SCHOLARSHIP,
                    title: '獎學金',
                    // 標題顏色，默認為black.main
                    text_color: '#fff',
                    // 標題背景顏色，默認為bg_color
                    bg_color_diy: '#23407d',
                    // 狀態欄字體是否黑色，默認true
                    isBarStyleBlack: false,
                },
                describe: t('查看澳大獎學金介紹頁', { ns: 'features' }),
                key_name: '獎學金',
                keywords: 'Scholarship, Awards, Financial Aid, 獎學金, 獎助學金, 資助, 獲獎',
            },
            // {
            //     phosphorIcon: 'note-pencil',
            //     fn_name: t('論文計劃', { ns: 'features' }),
            //     needLogin: false,
            //     go_where: 'Linking',
            //     webview_param: {
            //         url: UM_PAPER_PLAN,
            //         title: '論文計劃',
            //     },
            //     describe: t('你的論文計劃小幫手', { ns: 'features' }),
            //     key_name: '論文計劃',
            //     keywords: 'Thesis Planning, Paper, Research, Writing, 論文, 研究, 寫作, 計劃',
            // },
        ],
    },
    {
        title: t('設施與預約', { ns: 'features' }),
        iconTone: 'live',
        searchCategoryAlias: t('預約服務', { ns: 'features' }),
        fn: [
            {
                phosphorIcon: 'dumbbell',
                searchCategoryAlias: t('校園資訊', { ns: 'features' }),
                fn_name: t('健身人數', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_FITNESS_ROOM_USAGE,
                    title: '健身房使用人數',
                },
                describe: t('查看健身房當前使用人數', { ns: 'features' }),
                key_name: '健身人數',
                keywords: 'Fitness Room, Gym, Usage, Occupancy, 健身, 健身房, 人數, 使用情況, 佔用',
            },
            {
                phosphorIcon: 'basketball',
                iconTone: 'life',
                fn_name: t('體育預訂', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_SPORT_BOOKING,
                    title: 'UM 體育預訂',
                    // 標題顏色，默認為black.main
                    text_color: '#fff',
                    // 標題背景顏色，默認為bg_color
                    bg_color_diy: '#005f96',
                    // 狀態欄字體是否黑色，默認true
                    isBarStyleBlack: false,
                },
                describe: t('預約澳大體育場館的使用', { ns: 'features' }),
                key_name: '體育預訂',
                keywords: 'Sports Booking, Sports Facilities, Gym, Court, 體育, 運動, 場館, 健身, 預約',
            },
            {
                phosphorIcon: 'building',
                fn_name: t('場地預約', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_RBS,
                    title: 'UM 場地預約',
                    // 標題顏色，默認為black.main
                    // text_color: '#989898',
                    // 標題背景顏色，默認為bg_color
                    bg_color_diy: '#f8f8f8',
                    // 狀態欄字體是否黑色，默認true
                    // isBarStyleBlack: false,
                },
                describe: t('預約E6等建築的房間、場地', { ns: 'features' }),
                key_name: '場地預約',
                keywords: 'Venue Booking, Room Booking, Facility Booking, RBS, 場地, 房間, 預約, 資源預約',
            },
            {
                phosphorIcon: 'printer',
                iconTone: 'core',
                fn_name: t('打印', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_PRINT,
                    title: '打印',
                },
                describe: t('可以線上傳文件，到E6等地方使用有Web Print標識的打印機打印', { ns: 'features' }),
                key_name: '打印',
                keywords: 'Print, Printing, Web Print, Upload, 打印, 列印, 上傳, 列印機',
            },
            {
                phosphorIcon: 'wallet',
                iconTone: 'life',
                searchCategoryAlias: t('校園資訊', { ns: 'features' }),
                fn_name: t('打印餘額', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_PRINT_BALANCE,
                    title: '打印',
                },
                describe: t('查看在澳大打印服務的餘額', { ns: 'features' }),
                key_name: '打印餘額',
                keywords: 'Print Balance, Printing, Credit, 打印, 餘額, 列印, 額度',
            },
            {
                phosphorIcon: 'wrench',
                iconTone: 'alert',
                fn_name: t('維修預約', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_CMMS,
                    title: '維修預約(需澳大校園網)',
                    // 標題顏色，默認為black.main
                    // text_color: '#989898',
                    // 標題背景顏色，默認為bg_color
                    // bg_color_diy: 'red',
                    // 狀態欄字體是否黑色，默認true
                    // isBarStyleBlank: false,
                },
                describe: t('進入CMMS報修系統，可以對書院等各種設施的問題下單申請維修', { ns: 'features' }),
                key_name: '維修預約',
                keywords: 'Maintenance Booking, CMMS, Repair, Facility, 維修, 報修, 修理, 設施, 預約',
            },
            // {
            //     phosphorIcon: 'book-open',
            //     fn_name: t('Lib佔用', { ns: 'features' }),
            //     needLogin: false,
            //     go_where: 'Linking',
            //     webview_param: {
            //         url: UM_LIB_USING,
            //         title: 'UM 圖書館資源佔用',
            //         text_color: '#010101',
            //     },
            //     describe: t('包含圖書館的電腦、房間佔用情況、其他科技資訊等', { ns: 'features' }),
            //     key_name: 'Lib佔用',
            //     keywords: 'Library Occupancy, Library Resources, Computer, Room, 圖書館, 佔用, 電腦, 房間, 資源',
            // },
            {
                phosphorIcon: 'filing-cabinet',
                iconTone: 'core',
                fn_name: t('儲物箱', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_LOCKER,
                    title: 'UM 儲物箱租借',
                    // 標題顏色，默認為black.main
                    text_color: '#fff',
                    // 標題背景顏色，默認為bg_color
                    bg_color_diy: '#347bb7',
                    // 狀態欄字體是否黑色，默認true
                    isBarStyleBlack: false,
                },
                describe: t('租用教學樓見到的鐵櫃儲物箱', { ns: 'features' }),
                key_name: '儲物箱',
                keywords: 'Locker, Storage, Rental, 儲物箱, 租借, 鐵櫃, 存放',
            },
        ],
    },
    {
        title: t('校務服務', { ns: 'features' }),
        iconTone: 'core',
        searchCategoryAlias: t('校園資訊', { ns: 'features' }),
        fn: [
            {
                phosphorIcon: 'grid',
                fn_name: 'Portal',
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_PORTAL,
                    title: 'UM Portal',
                    // 標題顏色，默認為black.main
                    // text_color: '#fff',
                    // 標題背景顏色，默認為bg_color
                    // bg_color_diy: '#005f96',
                    // 狀態欄字體是否黑色，默認true
                    // isBarStyleBlack: false,
                },
                describe: t('進入澳大MyUM網頁查看完整功能', { ns: 'features' }),
                key_name: '更多服務',
                keywords: 'More Services, Portal, MyUM, All Services, 更多服務, 更多, 服務, 門戶, 全部功能',
            },
            {
                phosphorIcon: 'passport',
                iconTone: 'live',
                searchCategoryAlias: t('預約服務', { ns: 'features' }),
                fn_name: t('UM Pass', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_PASS,
                    title: 'UM Pass系統',
                    // 標題顏色，默認為black.main
                    // text_color: '#fff',
                    // 標題背景顏色，默認為bg_color
                    // bg_color_diy: '#005f96',
                    // 狀態欄字體是否黑色，默認true
                    // isBarStyleBlack: false,
                },
                describe: t('進入UM PASS設置頁面', { ns: 'features' }),
                key_name: 'UM Pass',
                keywords: 'UM Pass, Password, Account, Settings, 密碼, 帳號, 設置, 修改密碼',
            },
            {
                phosphorIcon: 'badge-verified',
                searchCategoryAlias: t('預約服務', { ns: 'features' }),
                fn_name: t('證明文件', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_DOCUMENTS,
                    title: 'UM 證明文件',
                },
                describe: t('申請澳大相關的證明文件、學生證補辦等', { ns: 'features' }),
                key_name: '證明文件',
                keywords: 'Documents, Certificate, Student Card, Application, 證明, 文件, 學生證, 申請',
            },
            {
                phosphorIcon: 'message-circle',
                iconTone: 'life',
                searchCategoryAlias: t('預約服務', { ns: 'features' }),
                fn_name: t('UM提意見', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_COMMENTS,
                    title: 'UM 好意見',
                    // 標題顏色，默認為black.main
                    // text_color: '#fff',
                    // 標題背景顏色，默認為bg_color
                    // bg_color_diy: '#005f96',
                    // 狀態欄字體是否黑色，默認true
                    // isBarStyleBlack: false,
                },
                describe: t('為UM的各部門提意見，校方會對意見做出回應', { ns: 'features' }),
                key_name: 'UM提意見',
                keywords: 'Feedback, Suggestion, Comment, Opinion, 意見, 建議, 反饋, 投訴',
            },
            {
                phosphorIcon: 'package',
                iconTone: 'alert',
                fn_name: t('失物認領', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_LOST_FOUND,
                    title: '失物認領',
                    // 標題顏色，默認為black.main
                    text_color: '#fff',
                    // 標題背景顏色，默認為bg_color
                    bg_color_diy: '#005f96',
                    // 狀態欄字體是否黑色，默認true
                    isBarStyleBlack: false,
                },
                describe: t('查看澳大官方失物認領列表', { ns: 'features' }),
                key_name: '失物認領',
                keywords: 'Lost and Found, Lost Items, Found Items, 失物, 遺失, 拾獲, 認領',
            },
        ],
    },
    {
        title: t('校園資訊與社群', { ns: 'features' }),
        iconTone: 'core',
        searchCategoryAlias: t('校園資訊', { ns: 'features' }),
        fn: [
            {
                phosphorIcon: 'megaphone',
                iconTone: 'alert',
                fn_name: t('電子公告', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: UM_BULLETIN,
                    title: '學生電子公告',
                    // text_color: white,
                    bg_color_diy: '#002c55',
                    isBarStyleBlack: false,
                },
                describe: t('查看澳大電子公告，最新的更新（未放到新聞和活動）會在這裡公示', { ns: 'features' }),
                key_name: '電子公告',
                keywords: 'E-Bulletin, Announcement, Notice, News, 公告, 通知, 消息, 更新',
            },
            {
                phosphorIcon: 'landmark',
                fn_name: t('學生會', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: 'https://info.umsu.org.mo/listdoc?_selector%5Bopen_doc_category_id%5D=1',
                    title: '學生會通告',
                    isBarStyleBlack: false,
                },
                describe: t('查看澳大學生會通告頁', { ns: 'features' }),
                key_name: '學生會',
                keywords: 'Student Union, UMSU, Announcement, 學生會, 通告, 學生組織',
            },
            {
                phosphorIcon: 'building-office',
                searchCategoryAlias: t('新生推薦', { ns: 'features' }),
                fn_name: t('澳大部門', { ns: 'features' }),
                needLogin: false,
                go_where: 'UMOrg',
                describe: t('UM部門，提供各種校內部門的資訊', { ns: 'features' }),
                key_name: '澳大部門',
                keywords: 'UM Departments, Organization, Office, 部門, 組織, 辦公室, 機構',
            },
            {
                phosphorIcon: 'home',
                iconTone: 'life',
                searchCategoryAlias: t('新生推薦', { ns: 'features' }),
                fn_name: t('書院', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: UM_RC,
                    title: '書院',
                    text_color: '#012d56',
                    bg_color_diy: '#fff',
                },
                describe: t('書院大全，快捷找到對應書院主頁', { ns: 'features' }),
                key_name: '書院',
                keywords: 'Residential College, RC, Dormitory, 書院, 宿舍, 住宿',
            },
            {
                phosphorIcon: 'messages-square',
                iconTone: 'life',
                fn_name: t('私聊', { ns: 'features' }),
                needLogin: true,
                go_where: 'HarborChatList',
                loginRoute: 'HarborChatList',
                describe: t('登入 Harbor 後查看私聊和未讀訊息，或找人聊天', { ns: 'features' }),
                // 保留原有識別碼，沿用已釘選的常用服務。
                key_name: '私信',
                keywords: 'Harbor, Direct Message, Private Message, DM, Chat, Inbox, Conversation, 私聊, 私信, 私訊, 消息, 聊天, 即時聊天, 對話, 收件箱, 未讀',
            },
            {
                phosphorIcon: 'users',
                iconTone: 'live',
                searchCategoryAlias: t('預約服務', { ns: 'features' }),
                fn_name: t('共享組隊', { ns: 'features' }),
                needLogin: true,
                go_where: 'MyTabbar',
                describe: t('登入後前往「我的」，建立或加入組隊、分享邀請、填寫空閒時間及選擇共享課表', { ns: 'features' }),
                key_name: '共享組隊',
                keywords: 'Team Schedule, Shared Timetable, Collaboration, Group, Invite, Availability, Meeting, 組隊, 協作, 共享, 課表, 邀請, 空閒時間, 約時間, 小組',
            },
            {
                phosphorIcon: 'search',
                searchCategoryAlias: t('課業發展', { ns: 'features' }),
                fn_name: t('圖書資源', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    url: UM_FIND_BOOKS,
                    title: '圖書資源',
                },
                describe: t('進入澳大圖書館的圖書資源頁，搜索澳大已購買的文獻資料、教科書等', { ns: 'features' }),
                key_name: '圖書資源',
                keywords: 'Resource Search, Library Search, Library Resources, Books, Papers, 圖書資源, 圖書, 搜索, 文獻, 書籍, 資料',
            },
            {
                phosphorIcon: 'contact-book',
                iconTone: 'life',
                searchCategoryAlias: t('新生推薦', { ns: 'features' }),
                fn_name: t('校友會', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: UM_ALUMNI,
                    title: '校友會',
                    text_color: '#012d56',
                    bg_color_diy: '#fff',
                },
                describe: t('UM校友會，也可以找到其他校友相關資訊的網站', { ns: 'features' }),
                key_name: '校友會',
                keywords: 'Alumni Association, Alumni, Graduates, 校友, 畢業生, 同學會',
            },
        ],
    },
    {
        title: t('新生指南', { ns: 'features' }),
        iconTone: 'life',
        searchCategoryAlias: t('新生推薦', { ns: 'features' }),
        fn: [
            {
                phosphorIcon: 'user-check',
                iconTone: 'live',
                fn_name: t('新生註冊', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: NEW_REG,
                    title: '新生註冊',
                    text_color: '#012d56',
                    bg_color_diy: '#fff',
                },
                describe: t('新生註冊圖文包及相關資料', { ns: 'features' }),
                key_name: '新生註冊',
                keywords: 'New Student Registration, Freshman Registration, 註冊, 報到, 新生, 入學',
            },
            {
                phosphorIcon: 'images',
                iconTone: 'core',
                fn_name: t('圖文包', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: NEW_INFOG,
                    title: '澳大圖文包',
                    text_color: '#012d56',
                    bg_color_diy: '#fff',
                },
                describe: t('澳大官方出品的新生圖文包，包括EELC等課程要求', { ns: 'features' }),
                key_name: '圖文包',
                keywords: 'Infographic, Guide, EELC, Freshman, 圖文, 指南, 新生, 課程要求',
            },
            {
                phosphorIcon: 'compass',
                fn_name: t('生存指南', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: NEW_SCZN,
                    title: '新鮮人要知道的億些Tips',
                    // text_color: black.second,
                    bg_color_diy: '#ededed',
                },
                describe: t('澳大生存指南公眾號歷史推文', { ns: 'features' }),
                key_name: '生存指南',
                keywords: 'Survival Guide, Tips, Freshman, New Student, 指南, 攻略, 新生, 資訊',
            },
            {
                phosphorIcon: 'luggage',
                fn_name: t('內地生', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: NEW_MAINLAND,
                    title: '成為賭王前的億些入學須知',
                    // text_color: black.second,
                    bg_color_diy: '#ededed',
                },
                describe: t('澳大生存指南公眾號給內地新生的一些指南建議', { ns: 'features' }),
                key_name: '內地生',
                keywords: 'Mainland Student, China, Freshman Guide, 內地, 中國, 新生, 入學',
            },
            {
                phosphorIcon: 'shield',
                iconTone: 'alert',
                fn_name: t('防詐騙', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: SCAME,
                    title: '防詐騙',
                    text_color: '#012d56',
                    bg_color_diy: '#fff',
                },
                describe: t('防詐騙圖文包，外地同學初次到達澳門要注意！', { ns: 'features' }),
                key_name: '防詐騙',
                keywords: 'Anti-Scam, Safety, Security, Fraud Prevention, 詐騙, 安全, 預防, 保護',
            },
        ],
    },
    {
        title: t('職涯', { ns: 'features' }),
        iconTone: 'core',
        fn: [
            {
                phosphorIcon: 'briefcase',
                searchCategoryAlias: t('校園資訊', { ns: 'features' }),
                fn_name: t('職位空缺', { ns: 'features' }),
                needLogin: false,
                go_where: 'Linking',
                webview_param: {
                    // import pathMap的鏈接進行跳轉
                    url: UM_JOB_SYSTEM,
                    title: '職位空缺',
                    // 標題顏色，默認為black.main
                    // text_color: '#fff',
                    // 標題背景顏色，默認為bg_color
                    // bg_color_diy: '#23407d',
                    // 狀態欄字體是否黑色，默認true
                    // isBarStyleBlack: false,
                },
                describe: t('查看澳大和其他公司在澳大發佈的招聘', { ns: 'features' }),
                key_name: '職位空缺',
                keywords: 'Job Vacancy, Job Openings, Recruitment, Career, 職位, 招聘, 工作, 空缺, 求職',
            },
            {
                phosphorIcon: 'anchor',
                iconTone: 'life',
                searchCategoryAlias: t('新生推薦', { ns: 'features' }),
                fn_name: t('職涯港', { ns: 'features' }),
                needLogin: false,
                go_where: 'Webview',
                webview_param: {
                    url: ARK_HARBOR,
                    title: '新鮮人要知道的億些Tips',
                    // text_color: black.second,
                    bg_color_diy: '#ededed',
                },
                describe: t('ARK職涯港論壇！求職、美食、校友應有盡有！', { ns: 'features' }),
                key_name: '職涯港',
                keywords: 'ARK Harbor, Forum, Career, Food, Alumni, 論壇, 求職, 美食, 校友, 討論',
            },
        ],
    },
].map(section => ({
    ...section,
    fn: section.fn.map(item => ({
        ...item,
        iconTone: item.iconTone || section.iconTone,
        searchCategoryAlias: [section.searchCategoryAlias, item.searchCategoryAlias]
            .filter(Boolean)
            .join(' '),
    })),
}));
