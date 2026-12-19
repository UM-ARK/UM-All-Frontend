import { Alert } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Toast from 'react-native-simple-toast';
import { t } from 'i18next';
import { normalizeImportText } from '../../../utils/parseImportData';

export function showPlanError(status) {
    const messages = {
        invalid: t('導入格式錯誤', { ns: 'timetable' }),
        wrongPeriod: t('貼上的課表與目前學期不同，請先切換學期。', { ns: 'timetable' }),
        unavailable: t('課表尚未就緒，請稍後再試。', { ns: 'timetable' }),
        unmatched: t('找不到可顯示的課節，請確認學期及課程資料。', { ns: 'timetable' }),
        failed: t('未能儲存課表，請再試一次。', { ns: 'timetable' }),
    };
    Alert.alert('', messages[status]);
}

export async function importTimetable(input, setInput, importFromISW, onSaved) {
    let text = normalizeImportText(input || '').trim();
    if (!text) {
        try {
            text = normalizeImportText((await Clipboard.getStringAsync()) || '').trim();
        } catch {
            Alert.alert('', t('未能讀取剪貼簿，請手動貼上課表。', { ns: 'timetable' }));
            return;
        }
    }

    if (text && text !== input) {
        // 貼上／剪貼簿若出現編碼亂碼，先還原成可讀文字
        setInput(text);
    }

    if (!text) {
        Alert.alert(
            '',
            t('請先貼上課表，再點選導入。', { ns: 'timetable' }),
        );
        return;
    }

    const result = await importFromISW(text);
    if (result === 'partial') {
        setInput('');
        Alert.alert('', t('已儲存課表，部分課節未能顯示，請確認學期及課程資料。', { ns: 'timetable' }));
        return true;
    }
    if (result !== 'saved') {
        showPlanError(result);
        return;
    }

    if (onSaved) {
        await onSaved();
    } else {
        setInput('');
        Toast.show(t('已導入到模擬課表', { ns: 'timetable' }));
    }
    return true;
}
