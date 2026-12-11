import * as Device from 'expo-device';
import { Platform } from 'react-native';

// 僅用於覆寫或補充 expo-device 尚未收錄的新機型號
const IPHONE_MODEL_OVERRIDE_MAP = {};

export const getPreciseDeviceName = () => {
    const modelId = Device.modelId;
    const modelName = Device.modelName;

    if (Platform.OS === 'ios' && modelId) {
        // 1. 模擬器處理（維持原有報表命名）
        if (modelId === 'i386' || modelId === 'x86_64' || modelId === 'arm64') {
            return 'iOS Simulator';
        }

        // 2. 優先使用 expo-device 原生解析的行銷名稱
        // 若 expo-device 尚未收錄該機型，modelName 會等於原始 modelId
        if (modelName && modelName !== modelId) {
            return modelName;
        }

        // 3. 針對 expo-device 尚未收錄的新機，使用本地補充對照表
        if (IPHONE_MODEL_OVERRIDE_MAP[modelId]) {
            return IPHONE_MODEL_OVERRIDE_MAP[modelId];
        }

        return modelId;
    }

    return modelName || modelId || 'Unknown Device';
};
