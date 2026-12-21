import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, TouchableOpacity, StyleSheet, FlatList } from 'react-native';

import Text from '../../../../components/AppText';
import { Calendar } from 'phosphor-react-native/src/icons/Calendar';
import { CloudSlash } from 'phosphor-react-native/src/icons/CloudSlash';
import { LinkBreak } from 'phosphor-react-native/src/icons/LinkBreak';
import PageState from '../../../../components/PageState';
import { withTideRefresh } from '../../../../components/TideRefresh';
import EventCard from '../components/EventCard';
import { useTheme, themes, uiStyle, ThemeContext } from '../../../../components/ThemeContext';
import { BASE_URI, BASE_HOST, GET } from '../../../../utils/pathMap';

import Toast from 'react-native-easy-toast';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { scale } from 'react-native-size-matters';

const TideFlatList = withTideRefresh(FlatList);

const AllEvents = (props) => {
    const { theme } = useTheme();
    const { t } = useTranslation('common');
    const { bg_color, white, black, viewShadow, themeColor } = theme;
    const styles = StyleSheet.create({
        loadMore: {
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: themeColor,
            paddingHorizontal: scale(10),
            paddingVertical: scale(10),
            borderRadius: scale(15),
            marginBottom: scale(5),
            ...viewShadow,
        },
    });

    const [dataPage, setDataPage] = useState(1);
    const toastRef = useRef(null);

    // 狀態管理
    const [eventData, setEventData] = useState(undefined);
    const [noMoreData, setNoMoreData] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [clubNum, setClubNum] = useState(undefined);

    // componentDidMount
    useEffect(() => {
        let params = props.route.params;
        // 由社團詳情頁跳轉
        if (params?.clubData?.club_num != null) {
            let clubData = params.clubData;
            setClubNum(clubData.club_num);
            getEventData(clubData.club_num);
        } else {
            setIsLoading(false);
        }
        // componentWillUnmount
        return () => {
            setDataPage(1);
        };
    }, []);

    useEffect(() => {
        if (dataPage === 1) {return;}
        if (isLoading) {return;}
        if (noMoreData) {return;}
        getEventData(clubNum);
    }, [dataPage]);


    const getEventData = async (club_num, page = dataPage) => {
        let URL = BASE_URI + GET.EVENT_INFO_CLUB_NUM_P;
        let num_of_item = 10;
        try {
            const res = await axios.get(URL, {
                params: {
                    club_num,
                    num_of_item,
                    page,
                },
            });
            let json = res.data;
            if (json.message === 'success') {
                let newDataArr = json.content;
                newDataArr.forEach(itm => {
                    itm.cover_image_url = BASE_HOST + itm.cover_image_url;
                });
                if (newDataArr.length < num_of_item) {
                    setNoMoreData(true);
                } else {
                    setNoMoreData(false);
                }
                if (page === 1) {
                    setEventData(newDataArr);
                } else if (eventData && eventData.length > 0) {
                    const tempArr = eventData.concat(newDataArr);
                    setEventData(tempArr);
                }
                return true;
            } else if (json.code === '2') {
                if (page === 1) {
                    setEventData([]);
                } else {
                    alert('已無更多數據');
                }
                setNoMoreData(true);
                return false;
            }
            throw new Error('Load failed');
        } catch (err) {
            console.log('err', err);
            toastRef.current?.show(t('活動資料載入失敗，請檢查網絡後再試'), 2000);
            return false;
        } finally {
            setIsLoading(false);
        }
    };

    // 載入更多
    const loadMoreData = () => {
        toastRef.current && toastRef.current.show('Data is Loading...', 2000);
        setDataPage(prev => prev + 1);
    };

    // 載入更多View
    const renderLoadMoreView = useCallback(() => (
        <View style={{
            justifyContent: 'center',
            alignItems: 'center',
            marginTop: scale(10),
            marginBottom: scale(50),
        }}>
            {noMoreData ? (
                <View style={{ alignItems: 'center' }}>
                    <Text style={{ ...uiStyle.defaultText, color: black.third }}>
                        沒有更多活動了，過一段時間再來吧~
                    </Text>
                    <Text style={{ ...uiStyle.defaultText }}>[]~(￣▽￣)~*</Text>
                </View>
            ) : (
                <TouchableOpacity
                    style={styles.loadMore}
                    activeOpacity={0.8}
                    onPress={loadMoreData}>
                    <Text style={{ ...uiStyle.defaultText, color: white, fontSize: scale(14) }}>
                        Load More
                    </Text>
                </TouchableOpacity>
            )}
        </View>
    ), [noMoreData]);

    // 活動列表渲染
    const renderEvent = useCallback(() => (
        eventData !== undefined && eventData.length > 0 && (
            <TideFlatList
                numColumns={2}
                columnWrapperStyle={{ justifyContent: 'center' }}
                data={eventData}
                renderItem={({ item, index }) => (
                    <EventCard
                        data={item}
                        index={index}
                        style={{
                            marginVertical: scale(8),
                            marginHorizontal: scale(4),
                        }}
                    />
                )}
                keyExtractor={item => item.event_id?.toString() || Math.random().toString()}
                ListFooterComponent={renderLoadMoreView}
                refreshing={isLoading}
                onRefresh={async () => {
                    setIsLoading(true);
                    const updated = await getEventData(clubNum, 1);
                    if (updated) {setDataPage(1);}
                    return updated;
                }}
            />
        )
    ), [eventData, isLoading, clubNum, getEventData, renderLoadMoreView]);

    return (
        <View style={{ flex: 1, backgroundColor: bg_color }}>
            {/* 渲染所有活動 */}
            {eventData?.length ? renderEvent() : isLoading ? (
                <PageState fullPage loading tone="orange" />
            ) : clubNum == null ? (
                <PageState fullPage tone="orange" icon={LinkBreak} title={t('無效的組織連結')} />
            ) : eventData ? (
                <PageState fullPage tone="orange" icon={Calendar} title={t('暫無活動')} />
            ) : (
                <PageState
                    fullPage
                    tone="orange"
                    icon={CloudSlash}
                    title={t('活動資料載入失敗，請檢查網絡後再試')}
                    actionLabel={t('重試')}
                    onAction={() => {
                        setIsLoading(true);
                        return getEventData(clubNum, 1);
                    }}
                />
            )}

            {/* Toast */}
            <Toast
                ref={toastRef}
                position="top"
                positionValue={'10%'}
                textStyle={{ color: white }}
                style={{
                    backgroundColor: themeColor,
                    borderRadius: scale(10),
                }}
            />
        </View>
    );
};

export default AllEvents;
