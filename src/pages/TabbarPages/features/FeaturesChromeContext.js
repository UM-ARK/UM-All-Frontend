import React, { createContext, useContext } from 'react';

const FeaturesChromeContext = createContext({
    topChromeHeight: 0,
    useNativeLiquidGlassHeader: false,
    isEditingFrequent: false,
    setIsEditingFrequent: () => {},
    coastHeaderTint: null,
});

export const FeaturesChromeProvider = ({
    topChromeHeight = 0,
    useNativeLiquidGlassHeader = false,
    isEditingFrequent = false,
    setIsEditingFrequent = () => {},
    coastHeaderTint = null,
    children,
}) => (
    <FeaturesChromeContext.Provider
        value={{
            topChromeHeight,
            useNativeLiquidGlassHeader,
            isEditingFrequent,
            setIsEditingFrequent,
            coastHeaderTint,
        }}>
        {children}
    </FeaturesChromeContext.Provider>
);

export const useFeaturesChrome = () => useContext(FeaturesChromeContext);

export default FeaturesChromeContext;
