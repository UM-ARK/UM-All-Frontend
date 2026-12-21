import { useCallback, useRef } from 'react';
import { Platform } from 'react-native';

import { navigateAfterDismissingModals } from '../../../../navigation/modalNavigation';
import { useWindowSizeClass } from '../../../../utils/windowSizeClass';

// 量度按壓區外層，避免把按壓縮放和列表間距計入收合位置。
export default function useHomeCardTransition(navigation, card, enabled, cardLayout = 'feed') {
    const cardRef = useRef(null);
    const { width, height } = useWindowSizeClass();
    const openCard = useCallback((screen, params) => {
        const openNormally = () => navigateAfterDismissingModals(navigation, screen, params);
        if (!cardRef.current) {return openNormally();}
        cardRef.current.measureInWindow((x, y, w, h) => {
            if (!(w > 0 && h > 0)) {return openNormally();}
            navigateAfterDismissingModals(navigation, 'HomeCardDetail', {
                screen,
                params: { ...params, fromHomeCard: true },
                card,
                cardLayout,
                cardFrame: {
                    x: x + w / 2, y: y + h / 2, width, height,
                    cardWidth: w, cardHeight: h,
                },
            });
        });
    }, [card, cardLayout, height, navigation, width]);

    return { cardRef, openDetail: enabled && Platform.OS !== 'web' ? openCard : undefined };
}
