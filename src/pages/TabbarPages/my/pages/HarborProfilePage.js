import React from 'react';
import {
    AccessibilityInfo,
    ActivityIndicator,
    Alert,
    BackHandler,
    Platform,
    StyleSheet,
    View,
} from 'react-native';

import { isLiquidGlassSupported } from '../../../../utils/glassEffect';
import { useIsFocused } from '@react-navigation/native';
import { HeaderBackButton, useHeaderHeight } from '@react-navigation/elements';
import { MenuView } from '@react-native-menu/menu';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useTranslation } from 'react-i18next';
import { KeyboardAwareScrollView, KeyboardToolbar } from 'react-native-keyboard-controller';
import PagerView from 'react-native-pager-view';
import Animated, {
    useAnimatedScrollHandler,
    useDerivedValue,
    useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scale, verticalScale } from 'react-native-size-matters';

import Text from '../../../../components/AppText';
import ActionSheet, { ScrollView as SheetScrollView } from '../../../../components/ControlledActionSheet';
import ScalePressable from '../../../../components/ScalePressable';
import SheetActionButton from '../../../../components/SheetActionButton';
import AnimatedActionIcon from '../../../../components/AnimatedActionIcon';
import TextInput from '../../../../components/AppTextInput';
import { uiStyle, useTheme } from '../../../../components/ThemeContext';
import { useHarborSession } from '../../../../contexts/HarborSessionContext';
import { logHarborOperation } from '../../../../utils/harbor/harborAnalytics';
import { useAppReducedMotion } from '../../../../contexts/ReducedMotionContext';
import { useSchedulingSession } from '../../../../contexts/SchedulingSessionContext';
import HarborAvatarPickerModal from '../components/HarborAvatarPickerModal';
import { withHarborAvatarBoundary } from '../components/HarborAvatarTransition';
import { AVATAR_SIZE, AVATAR_TOP, MINI_SIZE, ProfileAvatarLayer } from '../components/HarborProfileAvatar';
import HarborProfileHeader, { ProfileHeaderTitle, ProfileMedal } from '../components/HarborProfileHeader';
import HarborBadgeIcon from '../components/HarborBadgeIcon';
import HarborUsernameEditorModal from '../components/HarborUsernameEditorModal';
import PhosphorFeatureIcon from '../../info/home/search/components/PhosphorFeatureIcon';
import {
    createHarborDirectMessageChannel,
    resolveCanUploadCustomAvatar,
    selectHarborAvatar,
    updateHarborAvatar,
    updateHarborProfile,
    updateHarborUsername,
} from '../../../../utils/harbor/harborApi';
import {
    getHarborChatNotice,
    getHarborChatStartFailureReason,
} from '../../../../utils/harbor/harborChat';
import {
    fetchHarborProfileMetadataQuery,
    fetchHarborProfileQuery,
    invalidateHarborProfileQuery,
    readHarborProfileMetadataQuery,
    readHarborProfileQuery,
} from '../../../../utils/harbor/harborPageQueries';
import { openLink } from '../../../../utils/browser';
import { logToFirebase } from '../../../../utils/firebaseAnalytics';
import { ARK_HARBOR } from '../../../../utils/pathMap';
import { trigger } from '../../../../utils/trigger';

const AVATAR_SOURCE = require('../../../../static/img/logo_round.png');
const PROFILE_PAGER_SHADOW_SPACE = verticalScale(6);
const PROFILE_PAGER_INITIAL_HEIGHT = verticalScale(160);

const getHarborUsernameErrorMessage = error => {
    const data = error?.response?.data;
    const errors = data?.errors;
    if (Array.isArray(errors)) {
        return errors.filter(Boolean).join(' ');
    }
    if (typeof errors === 'string') {
        return errors;
    }
    return data?.error || data?.message || '';
};

const ProfileTextField = ({
    editable,
    label,
    multiline = false,
    onChangeText,
    placeholder,
    value,
    ...inputProps
}) => {
    const { theme } = useTheme();

    return (
        <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: theme.black.third }]}>
                {label}
            </Text>
            <TextInput
                {...inputProps}
                editable={editable}
                multiline={multiline}
                onChangeText={onChangeText}
                onFocus={() => trigger()}
                placeholder={placeholder}
                placeholderTextColor={theme.black.third}
                selectionColor={theme.themeColor}
                style={[
                    styles.input,
                    multiline && styles.multilineInput,
                    {
                        color: editable
                            ? theme.black.main
                            : theme.black.third,
                    },
                ]}
                value={value}
            />
        </View>
    );
};

const ProfileTabPager = ({ pagerRef, activePage, onPageSelected, children }) => {
    const initialPage = React.useRef(activePage).current;
    const [pageHeights, setPageHeights] = React.useState({});
    const pagerHeight = pageHeights[activePage] || PROFILE_PAGER_INITIAL_HEIGHT;

    const recordPageHeight = (index, event) => {
        const height = Math.ceil(event.nativeEvent.layout.height);
        setPageHeights(previous => (
            previous[index] === height ? previous : { ...previous, [index]: height }
        ));
    };

    return (
        <PagerView
            ref={pagerRef}
            style={[styles.profilePager, { height: pagerHeight }]}
            initialPage={initialPage}
            offscreenPageLimit={1}
            onPageSelected={onPageSelected}>
            {React.Children.map(children, (page, index) => (
                <View
                    collapsable={false}
                    accessibilityElementsHidden={index !== activePage}
                    importantForAccessibility={index === activePage ? 'auto' : 'no-hide-descendants'}>
                    {/* 各頁以內容高度獨立量測，外層仍可上下捲動。 */}
                    <View style={styles.profilePagerPageContent} onLayout={event => recordPageHeight(index, event)}>
                        {page}
                    </View>
                </View>
            ))}
        </PagerView>
    );
};

const ProfileBadgeSheet = ({ badge, onClose }) => {
    const { theme } = useTheme();
    const { t, i18n } = useTranslation('my');
    const reducedMotion = useAppReducedMotion();
    const sheet = React.useRef(null);
    const earnedAt = badge?.date
        ? new Intl.DateTimeFormat(i18n.language === 'en' ? 'en' : 'zh-HK', {
              year: 'numeric',
              month: 'long',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hourCycle: 'h23',
          }).format(badge.date)
        : null;

    return (
        <ActionSheet
            ref={sheet}
            visible={Boolean(badge)}
            gestureEnabled
            animated={!reducedMotion}
            useBottomSafeAreaPadding
            onClose={onClose}
            containerStyle={{ backgroundColor: theme.white }}>
            {badge ? (
                <SheetScrollView contentContainerStyle={styles.badgeSheet}>
                    <View style={styles.badgeEmblem}>
                        <ProfileMedal active index={0}>
                            <HarborBadgeIcon badge={badge} />
                        </ProfileMedal>
                    </View>
                    <Text style={[styles.badgeTitle, { color: theme.black.main }]}>
                        {badge.name}
                    </Text>
                    <Text style={[styles.badgeTime, { color: theme.accentForeground }]}>
                        {earnedAt ? t('獲得於 {{date}}', { date: earnedAt }) : t('日期不詳')}
                    </Text>
                    <Text style={[styles.badgeDetails, { color: theme.black.second }]}>
                        {badge.description || t('Harbor 社群徽章')}
                    </Text>
                    <SheetActionButton label={t('知道了')} onPress={() => sheet.current?.hide()} />
                </SheetScrollView>
            ) : null}
        </ActionSheet>
    );
};

const HarborProfilePage = ({ navigation, route }) => {
    const isFocused = useIsFocused();
    const { theme } = useTheme();
    const reducedMotion = useAppReducedMotion();
    const {syncIdentity} = useSchedulingSession();
    const { t } = useTranslation('my');
    const { user, refresh } = useHarborSession();
    const headerHeight = useHeaderHeight();
    const sessionUsername = user?.username || '';
    const [renamedUsername, setRenamedUsername] = React.useState('');
    const requestedUsername = String(
        renamedUsername || route?.params?.username || sessionUsername,
    );
    const isOwnProfile = Boolean(
        sessionUsername &&
        requestedUsername.toLowerCase() === sessionUsername.toLowerCase(),
    );
    const [viewedUser, setViewedUser] = React.useState(() =>
        isOwnProfile ? user : readHarborProfileQuery(requestedUsername),
    );
    const [isLoadingProfile, setIsLoadingProfile] = React.useState(
        !isOwnProfile && !readHarborProfileQuery(requestedUsername),
    );
    const [profileError, setProfileError] = React.useState(false);
    const [mode, setMode] = React.useState(
        isOwnProfile && route?.params?.mode === 'edit' ? 'edit' : 'preview',
    );
    const profilePagerRef = React.useRef(null);
    const activeProfilePageRef = React.useRef(0);
    const [activeProfilePage, setActiveProfilePage] = React.useState(0);
    const [selectedBadgeId, setSelectedBadgeId] = React.useState(null);
    const selectProfileTab = index => {
        if (reducedMotion) {
            profilePagerRef.current?.setPageWithoutAnimation(index);
        } else {
            profilePagerRef.current?.setPage(index);
        }
    };
    const handleProfilePageSelected = ({ nativeEvent: { position } }) => {
        if (activeProfilePageRef.current !== position) {
            activeProfilePageRef.current = position;
            setActiveProfilePage(position);
            trigger('selection');
        }
    };
    const isEditing = isOwnProfile && mode === 'edit';
    const username = viewedUser?.username || requestedUsername;
    const profile = React.useMemo(
        () => viewedUser?.profile || {},
        [viewedUser?.profile],
    );
    const [bio, setBio] = React.useState(profile.bio || '');
    const [location, setLocation] = React.useState(profile.location || '');
    const [website, setWebsite] = React.useState(profile.website || '');
    const [workStatus, setWorkStatus] = React.useState(
        profile.workStatus || '',
    );
    const initialMetadata = React.useMemo(
        () => readHarborProfileMetadataQuery(),
        [],
    );
    const [workStatusField, setWorkStatusField] = React.useState(
        initialMetadata?.workStatusField || null,
    );
    const [isLoadingMetadata, setIsLoadingMetadata] = React.useState(
        !initialMetadata,
    );
    const [metadataError, setMetadataError] = React.useState(false);
    const [isSaving, setIsSaving] = React.useState(false);
    const [isUpdatingUsername, setIsUpdatingUsername] = React.useState(false);
    const [isUsernameEditorVisible, setIsUsernameEditorVisible] =
        React.useState(false);
    const [minUsernameLength, setMinUsernameLength] = React.useState(
        initialMetadata?.minUsernameLength || 3,
    );
    const [maxUsernameLength, setMaxUsernameLength] = React.useState(
        initialMetadata?.maxUsernameLength || 20,
    );
    const [isOpeningChat, setIsOpeningChat] = React.useState(false);
    const [isUpdatingAvatar, setIsUpdatingAvatar] = React.useState(false);
    const [isAvatarPickerVisible, setIsAvatarPickerVisible] =
        React.useState(false);
    const [pendingAvatar, setPendingAvatar] = React.useState(null);
    const [selectableAvatars, setSelectableAvatars] = React.useState(
        initialMetadata?.selectableAvatars || [],
    );
    const [selectableAvatarsMode, setSelectableAvatarsMode] =
        React.useState(initialMetadata?.selectableAvatarsMode || 'disabled');
    const canUploadCustomAvatar = React.useMemo(
        () =>
            resolveCanUploadCustomAvatar(
                {selectable_avatars_mode: selectableAvatarsMode},
                user,
            ),
        [
            selectableAvatarsMode,
            user,
            user?.canUploadAvatar,
            user?.isAdmin,
            user?.isModerator,
            user?.trustLevel,
        ],
    );

    React.useEffect(() => {
        setMode(
            isOwnProfile && route?.params?.mode === 'edit'
                ? 'edit'
                : 'preview',
        );
    }, [isOwnProfile, requestedUsername, route?.params?.mode]);

    React.useEffect(() => {
        if (isOwnProfile) {
            setViewedUser(user);
            setIsLoadingProfile(false);
            setProfileError(false);
            return;
        }

        let isActive = true;
        const cachedProfile = readHarborProfileQuery(requestedUsername);
        if (cachedProfile) {
            setViewedUser(cachedProfile);
        } else {
            setViewedUser(null);
            setIsLoadingProfile(true);
        }
        setProfileError(false);

        fetchHarborProfileQuery(requestedUsername)
            .then(nextUser => {
                if (isActive) {
                    logHarborOperation('profile_load', 'success');
                    setViewedUser(nextUser);
                }
            })
            .catch(error => {
                if (isActive && error?.name !== 'CanceledError') {
                    logHarborOperation('profile_load', cachedProfile ? 'partial_success' : 'failure', { error });
                    setProfileError(!cachedProfile);
                }
            })
            .finally(() => {
                if (isActive) {
                    setIsLoadingProfile(false);
                }
            });

        return () => {
            isActive = false;
        };
    }, [isOwnProfile, requestedUsername, user]);

    React.useEffect(() => {
        setBio(profile.bio || '');
        setLocation(profile.location || '');
        setWebsite(profile.website || '');
        setWorkStatus(profile.workStatus || '');
    }, [profile]);

    React.useEffect(() => {
        let isActive = true;

        if (!isOwnProfile) {
            setIsLoadingMetadata(false);
            return undefined;
        }

        const cachedMetadata = readHarborProfileMetadataQuery();
        if (cachedMetadata) {
            setWorkStatusField(cachedMetadata.workStatusField);
            setSelectableAvatars(cachedMetadata.selectableAvatars);
            setSelectableAvatarsMode(
                cachedMetadata.selectableAvatarsMode || 'disabled',
            );
            setMinUsernameLength(cachedMetadata.minUsernameLength || 3);
            setMaxUsernameLength(cachedMetadata.maxUsernameLength || 20);
            setIsLoadingMetadata(false);
        }

        fetchHarborProfileMetadataQuery()
            .then(metadata => {
                if (isActive) {
                    setWorkStatusField(metadata.workStatusField);
                    setSelectableAvatars(metadata.selectableAvatars);
                    setSelectableAvatarsMode(
                        metadata.selectableAvatarsMode || 'disabled',
                    );
                    setMinUsernameLength(metadata.minUsernameLength || 3);
                    setMaxUsernameLength(metadata.maxUsernameLength || 20);
                    setMetadataError(!metadata.workStatusField);
                    if (__DEV__) {
                        console.log('[HarborProfile] avatar.metadata.loaded', {
                            count: metadata.selectableAvatars.length,
                            selectableAvatarsMode:
                                metadata.selectableAvatarsMode,
                        });
                    }
                }
            })
            .catch(error => {
                if (isActive && error?.name !== 'CanceledError') {
                    setMetadataError(true);
                    if (__DEV__) {
                        console.warn('[HarborProfile] avatar.metadata.failed', {
                            errorCode: error?.code || null,
                            httpStatus: error?.response?.status || null,
                            message: error?.message || String(error),
                        });
                    }
                }
            })
            .finally(() => {
                if (isActive) {
                    setIsLoadingMetadata(false);
                }
            });

        return () => {
            isActive = false;
        };
    }, [isOwnProfile]);

    React.useEffect(() => {
        if (isOwnProfile && !user?.profile) {
            refresh().catch(() => { });
        }
    }, [isOwnProfile, refresh, user?.profile]);

    const initialValues = {
        bio: profile.bio || '',
        location: profile.location || '',
        website: profile.website || '',
        workStatus: profile.workStatus || '',
    };
    const hasChanges =
        bio !== initialValues.bio ||
        location !== initialValues.location ||
        website !== initialValues.website ||
        workStatus !== initialValues.workStatus;

    const handleEditBack = () => {
        if (isSaving) {
            return;
        }
        const finishExit = () => {
            setBio(initialValues.bio);
            setLocation(initialValues.location);
            setWebsite(initialValues.website);
            setWorkStatus(initialValues.workStatus);
            if (route?.params?.mode !== 'edit') {
                setMode('preview');
            } else {
                navigation.goBack();
            }
        };
        if (!hasChanges) {
            trigger();
            finishExit();
            return;
        }
        trigger('warning');
        Alert.alert(
            t('放棄編輯？'),
            t('目前的修改尚未儲存，確定要離開嗎？'),
            [
                {
                    text: t('繼續編輯'),
                    style: 'cancel',
                    onPress: () => trigger(),
                },
                {
                    text: t('放棄'),
                    style: 'destructive',
                    onPress: () => {
                        trigger();
                        finishExit();
                    },
                },
            ],
        );
    };

    React.useEffect(() => {
        if (!isFocused || Platform.OS !== 'android' || !isEditing) {
            return undefined;
        }
        const sub = BackHandler.addEventListener('hardwareBackPress', () => {
            handleEditBackRef.current?.();
            return true;
        });
        return () => sub.remove();
    }, [isEditing, isFocused]);
    const canEditWorkStatus = Boolean(
        profile.canEdit &&
        workStatusField?.editable &&
        workStatusField.options.length,
    );
    const canSave = Boolean(
        isOwnProfile &&
        profile.canEdit &&
        hasChanges &&
        !isSaving &&
        !isUpdatingUsername &&
        !isUpdatingAvatar &&
        username,
    );
    const scrollY = useSharedValue(0);
    const { top: topInset } = useSafeAreaInsets();
    const titleWidth = useSharedValue(MINI_SIZE);
    const miniFrame = useDerivedValue(() => ({
        x: (MINI_SIZE - titleWidth.get()) / 2,
        y: (topInset - headerHeight - AVATAR_SIZE) / 2 - AVATAR_TOP,
    }));
    const handleScroll = useAnimatedScrollHandler(event => {
        scrollY.set(event.contentOffset.y);
    });
    const avatarSource = React.useMemo(() => {
        const uri = viewedUser?.profileAvatarUrl || viewedUser?.avatarUrl;
        return uri ? { uri } : AVATAR_SOURCE;
    }, [viewedUser?.profileAvatarUrl, viewedUser?.avatarUrl]);
    const name = viewedUser?.displayName || username;
    const showProfile = !isEditing && !profileError && !isLoadingProfile;
    const shareAvatar = Boolean(showProfile && isOwnProfile && user?.id != null &&
        route?.params?.fromMy && !reducedMotion);
    const transparentHeader = isLiquidGlassSupported || shareAvatar;
    const [entered, setEntered] = React.useState(false);
    React.useLayoutEffect(() => {
        if (!route.params?.avatarFrame) return undefined;
        return navigation.addListener('transitionEnd', event => {
            if (!event.data.closing) setEntered(true);
        });
    }, [navigation, route.params?.avatarFrame]);
    const ProfileScrollView = isEditing ? KeyboardAwareScrollView : Animated.ScrollView;
    React.useLayoutEffect(() => {
        scrollY.set(0);
    }, [isEditing, scrollY]);
    const unavailableSections = viewedUser?.unavailableProfileSections || [];
    const isSummaryVisible = !unavailableSections.includes('summary');
    const areBadgesVisible = !unavailableSections.includes('badges');
    const badgeRows = React.useMemo(() => {
        if (!areBadgesVisible) return [];
        return (viewedUser?.badges || []).map(badge => {
            const date = badge.grantedAt ? new Date(badge.grantedAt) : null;
            if (!date || !Number.isFinite(date.getTime())) {
                return { ...badge, date: null, dateLabel: t('日期不詳') };
            }
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const day = String(date.getDate()).padStart(2, '0');
            return { ...badge, date, dateLabel: `${date.getFullYear()}/${month}/${day}` };
        });
    }, [areBadgesVisible, viewedUser?.badges, t]);
    const publicInfoItems = [
        {
            key: 'bio',
            icon: 'user-circle',
            tone: 'blue',
            label: t('個人簡介'),
            value: profile.bio,
            add: isOwnProfile && profile.canEdit && profile.canChangeBio && t('新增個人簡介'),
        },
        {
            key: 'workStatus',
            icon: 'briefcase',
            tone: 'green',
            label: t('工作狀態'),
            value: profile.workStatus,
            add: isOwnProfile && canEditWorkStatus && t('新增工作狀態'),
        },
        {
            key: 'location',
            icon: 'map-pin',
            tone: 'coral',
            label: t('地點'),
            value: profile.location,
            add: isOwnProfile && profile.canEdit && profile.canChangeLocation && t('新增地點'),
        },
        {
            key: 'website',
            icon: 'link',
            tone: 'blue',
            label: t('個人網站'),
            value: profile.website,
            link: profile.website,
            add: isOwnProfile && profile.canEdit && profile.canChangeWebsite && t('新增個人網站'),
        },
        {
            key: 'joinedAt',
            icon: 'calendar',
            tone: 'green',
            label: t('加入時間'),
            value: viewedUser?.joinedAt,
        },
    ].filter(item => item.value || item.add);
    const activityItems = isSummaryVisible ? [
        viewedUser?.stats?.find(item => item.key === 'daysVisited'),
        viewedUser?.contributions?.find(item => item.key === 'topicsViewed'),
        viewedUser?.stats?.find(item => item.key === 'readTime'),
    ].filter(Boolean) : [];
    const workStatusActions = (workStatusField?.options || []).map(option => ({
        id: option,
        title: option,
        state: option === workStatus ? 'on' : 'off',
    }));

    const showOperationError = () => {
        Alert.alert(
            t('Harbor 操作失敗'),
            t('無法更新 Harbor 個人資料，請稍後再試。'),
            [{ text: t('確定'), onPress: () => trigger() }],
        );
    };

    const [justSaved, setJustSaved] = React.useState(false);
    React.useEffect(() => {
        if (!justSaved) return undefined;
        const timer = setTimeout(() => setJustSaved(false), 1100);
        return () => clearTimeout(timer);
    }, [justSaved]);

    const handleSave = async () => {
        trigger();
        if (
            workStatusField?.required &&
            canEditWorkStatus &&
            !workStatus.trim()
        ) {
            Alert.alert(t('請選擇工作狀態'));
            return;
        }

        setIsSaving(true);
        try {
            await updateHarborProfile(username, {
                ...(profile.canChangeBio ? { bio } : {}),
                ...(profile.canChangeLocation ? { location } : {}),
                ...(profile.canChangeWebsite ? { website } : {}),
                ...(canEditWorkStatus
                    ? {
                        workStatus,
                        workStatusFieldId: workStatusField.id,
                    }
                    : {}),
            });
            invalidateHarborProfileQuery(username);
            await refresh();
            trigger('success');
            setJustSaved(true);
            setMode('preview');
            AccessibilityInfo.announceForAccessibility(t('Harbor 個人資料已更新。'));
            logToFirebase('harbor_profile_action', {
                action: 'edit_save',
                outcome: 'success',
            });
        } catch (error) {
            logToFirebase('harbor_profile_action', {
                action: 'edit_save',
                outcome: 'failure',
            });
            showOperationError();
        } finally {
            setIsSaving(false);
        }
    };

    const handleSaveRef = React.useRef(null);
    handleSaveRef.current = handleSave;
    const handleEditBackRef = React.useRef(null);
    handleEditBackRef.current = handleEditBack;

    React.useLayoutEffect(() => {
        const showHeaderAction =
            isOwnProfile && !isLoadingProfile && !profileError;
        const canPressHeaderSave = isEditing ? canSave : true;

        navigation.setOptions({
            headerTitle: shareAvatar ? '' : showProfile
                ? () => <ProfileHeaderTitle scrollY={scrollY} source={avatarSource} name={name} />
                : isEditing ? t('編輯個人資料') : t('Harbor 個人資料'),
            headerTransparent: transparentHeader,
            headerBlurEffect: transparentHeader ? null : 'systemThinMaterial',
            headerStyle: {
                backgroundColor: transparentHeader
                    ? 'transparent'
                    : showProfile ? theme.serviceCoast.day.shallow : theme.bg_color,
            },
            gestureEnabled: !isEditing,
            headerBackVisible: !isEditing,
            headerLeft: isEditing
                ? props => (
                      <HeaderBackButton
                          {...props}
                          label=""
                          onPress={() => handleEditBackRef.current?.()}
                      />
                  )
                : undefined,
            headerRight:
                showHeaderAction && !isLiquidGlassSupported
                    ? () => (
                          <ScalePressable
                              accessibilityRole="button"
                              disabled={!canPressHeaderSave}
                              onPress={() => {
                                  if (isEditing) {
                                      handleSaveRef.current?.();
                                  } else {
                                      trigger();
                                      setMode('edit');
                                  }
                              }}
                              style={[
                                  styles.headerActionButton,
                                  {
                                      backgroundColor: isEditing
                                          ? canSave
                                              ? theme.themeColor
                                              : theme.disabled
                                          : theme.pressOverlay,
                                  },
                              ]}>
                              <Text
                                  style={[
                                      styles.headerActionText,
                                      {
                                          color: isEditing
                                              ? theme.trueWhite
                                              : theme.black.main,
                                      },
                                  ]}>
                                  {isEditing
                                      ? isSaving
                                          ? t('正在儲存…')
                                          : t('儲存')
                                      : justSaved ? (
                                          <PhosphorFeatureIcon weight="fill" name="check-circle" color={theme.themeColor} size={scale(17)} />
                                      ) : t('編輯')}
                              </Text>
                          </ScalePressable>
                      )
                    : undefined,
            unstable_headerRightItems:
                showHeaderAction && isLiquidGlassSupported
                    ? () =>
                          isEditing
                              ? [
                                    {
                                        type: 'button',
                                        label: isSaving
                                            ? t('正在儲存…')
                                            : t('儲存'),
                                        accessibilityLabel: t('儲存'),
                                        disabled: !canSave,
                                        icon: {
                                            type: 'sfSymbol',
                                            name: 'checkmark',
                                        },
                                        tintColor: canSave
                                            ? theme.themeColor
                                            : theme.disabled,
                                        onPress: () => {
                                            handleSaveRef.current?.();
                                        },
                                    },
                                ]
                              : [
                                    {
                                        type: 'button',
                                        label: justSaved ? t('已儲存') : t('編輯'),
                                        accessibilityLabel: justSaved ? t('已儲存') : t('編輯個人資料'),
                                        icon: {
                                            type: 'sfSymbol',
                                            name: justSaved ? 'checkmark.circle.fill' : 'pencil',
                                        },
                                        tintColor: justSaved ? theme.themeColor : theme.black.main,
                                        onPress: () => {
                                            trigger();
                                            setMode('edit');
                                        },
                                    },
                                ]
                    : undefined,
        });
    }, [
        avatarSource,
        canSave,
        isEditing,
        justSaved,
        shareAvatar,
        transparentHeader,
        name,
        scrollY,
        showProfile,
        theme.bg_color,
        theme.serviceCoast.day.shallow,
        isLoadingProfile,
        isOwnProfile,
        isSaving,
        navigation,
        profileError,
        t,
        theme.black.main,
        theme.disabled,
        theme.pressOverlay,
        theme.themeColor,
        theme.trueWhite,
    ]);

    const handleUsernameSubmit = async newUsername => {
        if (isUpdatingUsername) {
            return;
        }

        setIsUpdatingUsername(true);
        try {
            const result = await updateHarborUsername(username, newUsername);
            invalidateHarborProfileQuery(username);
            invalidateHarborProfileQuery(newUsername);
            const nextUser = await refresh();
            const resolvedUsername =
                result?.username || nextUser?.username || newUsername;
            setRenamedUsername(resolvedUsername);
            if (nextUser) {
                setViewedUser(nextUser);
            }
            syncIdentity().catch(() => null);
            setIsUsernameEditorVisible(false);
            logToFirebase('harbor_profile_action', {
                action: 'username_update',
                outcome: 'success',
            });
            Alert.alert(
                t('使用者名稱已更新'),
                t('你在 Harbor 的使用者名稱已改為 @{{username}}。', {
                    username: resolvedUsername,
                }),
            );
        } catch (error) {
            logToFirebase('harbor_profile_action', {
                action: 'username_update',
                outcome: 'failure',
            });
            Alert.alert(
                t('無法修改使用者名稱'),
                getHarborUsernameErrorMessage(error) ||
                    t('Harbor 暫時無法修改使用者名稱，請稍後再試。'),
                [{ text: t('確定'), onPress: () => trigger() }],
            );
        } finally {
            setIsUpdatingUsername(false);
        }
    };

    const handleAvatarPress = () => {
        trigger();
        if (isSaving || isUpdatingAvatar || isUpdatingUsername) {
            return;
        }

        setPendingAvatar(null);
        setIsAvatarPickerVisible(true);
    };

    const handleUploadAvatar = async () => {
        if (isSaving || isUpdatingAvatar || !canUploadCustomAvatar) {
            return;
        }

        try {
            const permission =
                await ImagePicker.getMediaLibraryPermissionsAsync();
            let permissionStatus = permission.status;
            if (permissionStatus !== 'granted') {
                const result =
                    await ImagePicker.requestMediaLibraryPermissionsAsync();
                permissionStatus = result.status;
            }
            if (permissionStatus !== 'granted') {
                Alert.alert(
                    t('無法選擇圖片'),
                    t('請允許相片權限後再更換頭像。'),
                );
                return;
            }

            const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ['images'],
                allowsEditing: true,
                aspect: [1, 1],
                quality: 0.9,
            });
            if (result.canceled || !result.assets?.[0]) {
                return;
            }

            const asset = result.assets[0];
            setPendingAvatar({
                type: 'upload',
                url: asset.uri,
                image: {
                    uri: asset.uri,
                    fileName: asset.fileName,
                    mimeType: asset.mimeType,
                },
            });
        } catch (error) {
            Alert.alert(
                t('Harbor 操作失敗'),
                t('無法更新 Harbor 頭像，請稍後再試。'),
                [{ text: t('確定'), onPress: () => trigger() }],
            );
        }
    };

    const handleSelectAvatar = avatar => {
        setPendingAvatar({
            type: 'selectable',
            ...avatar,
        });
    };

    const handleCloseAvatarPicker = () => {
        setPendingAvatar(null);
        setIsAvatarPickerVisible(false);
    };

    const handleConfirmAvatar = async () => {
        if (isUpdatingAvatar || !pendingAvatar) {
            return;
        }

        setIsUpdatingAvatar(true);
        try {
            if (pendingAvatar.type === 'upload') {
                await updateHarborAvatar(
                    username,
                    pendingAvatar.image,
                    {userId: viewedUser?.id},
                );
            } else {
                await selectHarborAvatar(username, pendingAvatar.value);
            }
            syncIdentity().catch(() => null);
            invalidateHarborProfileQuery(username);
            await refresh();
            logToFirebase('harbor_profile_action', {
                action: 'avatar_update',
                outcome: 'success',
            });
            handleCloseAvatarPicker();
        } catch (error) {
            logToFirebase('harbor_profile_action', {
                action: 'avatar_update',
                outcome: 'failure',
            });
            Alert.alert(
                t('Harbor 操作失敗'),
                t('無法更新 Harbor 頭像，請稍後再試。'),
                [{ text: t('確定'), onPress: () => trigger() }],
            );
        } finally {
            setIsUpdatingAvatar(false);
        }
    };

    const openHarborProfileSettings = () => {
        logToFirebase('funcUse', { funcName: 'harbor_profile_settings' });
        openLink({
            URL: `${ARK_HARBOR}/u/${encodeURIComponent(
                username,
            )}/preferences/profile`,
            mode: 'fullScreen',
        });
    };

    const chatRestriction = getHarborChatStartFailureReason(null, user) ||
        (viewedUser?.canChat === false || viewedUser?.canChatUser === false
            ? 'peer'
            : null);

    const showChatRestriction = (reason, error) => {
        const actions = [{text: t('確定'), onPress: () => trigger()}];
        if (['privacy', 'direct', 'eligibility', 'disabled', 'self'].includes(reason)) {
            actions.push({
                text: t('前往 Chat'),
                onPress: () => navigation.navigate('HarborChatList'),
            });
        }
        Alert.alert(
            t('無法開始 Chat'),
            getHarborChatNotice(t, reason, error) ||
                t('暫時無法開始 Chat，請檢查網絡後再試。'),
            actions,
        );
    };

    const openHarborChat = async () => {
        if (!username || isOpeningChat) {
            return;
        }
        logToFirebase('harbor_profile_action', { action: 'chat_start' });
        trigger();
        if (chatRestriction) {
            showChatRestriction(chatRestriction);
            return;
        }
        setIsOpeningChat(true);
        try {
            const channel = await createHarborDirectMessageChannel(username);
            if (!channel) {
                throw new Error('Invalid Harbor Chat channel');
            }
            navigation.navigate('HarborChatChannel', {
                channelId: channel.id,
                channelTitle:
                    channel.title || viewedUser?.displayName || username,
                channelAvatarUrl: channel.avatarUrl,
                channelUsers: channel.users,
                isGroup: channel.isGroup,
            });
        } catch (error) {
            showChatRestriction(getHarborChatStartFailureReason(error, user), error);
        } finally {
            setIsOpeningChat(false);
        }
    };

    const openHarborProfile = () => {
        logToFirebase('funcUse', { funcName: 'harbor_profile_web' });
        openLink({
            URL: `${ARK_HARBOR}/u/${encodeURIComponent(username)}/summary`,
            mode: 'fullScreen',
        });
    };

    return (
        <View style={[styles.container, { backgroundColor: theme.bg_color }]}>
            {showProfile && transparentHeader ? (
                <View style={{
                    height: headerHeight,
                    paddingTop: topInset,
                    backgroundColor: theme.serviceCoast.day.shallow,
                    alignItems: 'center',
                    justifyContent: 'center',
                }}>
                    {shareAvatar ? (
                        <ProfileHeaderTitle
                            scrollY={scrollY}
                            name={name}
                            onLayout={event => titleWidth.set(event.nativeEvent.layout.width)}
                        />
                    ) : null}
                </View>
            ) : null}
            <ProfileScrollView
                {...(isEditing ? { bottomOffset: verticalScale(72) } : {
                    onScroll: handleScroll,
                    scrollEventThrottle: 16,
                    stickyHeaderIndices: showProfile ? [1] : undefined,
                })}
                contentInset={
                    !showProfile && isLiquidGlassSupported ? { top: headerHeight } : undefined
                }
                contentOffset={
                    !showProfile && isLiquidGlassSupported
                        ? { x: 0, y: -headerHeight }
                        : undefined
                }
                contentInsetAdjustmentBehavior={
                    transparentHeader ? 'never' : 'automatic'
                }
                contentContainerStyle={[styles.content, showProfile && styles.previewContent]}
                directionalLockEnabled={!isEditing}
                keyboardDismissMode="interactive"
                keyboardShouldPersistTaps="handled"
                scrollIndicatorInsets={
                    !showProfile && isLiquidGlassSupported ? { top: headerHeight } : undefined
                }
                showsVerticalScrollIndicator={false}>
                {showProfile ? (
                    <HarborProfileHeader
                        user={viewedUser}
                        username={username}
                        source={avatarSource}
                        miniFrame={shareAvatar ? miniFrame : null}
                        isOwnProfile={isOwnProfile}
                        scrollY={scrollY}
                        summaryVisible={isSummaryVisible}
                        badgesVisible={areBadgesVisible}
                        onTopics={() => {
                            trigger();
                            navigation.navigate('HarborActivity', {
                                kind: 'topics',
                                title: t('建立話題'),
                                username,
                            });
                        }}
                        onBadges={() => selectProfileTab(1)}
                        onChat={sessionUsername && !isOwnProfile ? openHarborChat : null}
                        openingChat={isOpeningChat}
                        chatRestriction={chatRestriction}
                    />
                ) : null}
                {showProfile ? (
                    <View style={[styles.underlineTabs, {
                        backgroundColor: theme.white,
                        borderBottomColor: theme.featuresScreen.divider,
                    }]}>
                        {/* ScrollView 會把吸頂項目的樣式移到外層，橫排要放在內層。 */}
                        <View style={styles.underlineTabRow}>
                            {[t('公開資料'), t('論壇成就')].map((label, index) => {
                                const selected = activeProfilePage === index;
                                return (
                                    <ScalePressable
                                        accessibilityRole="tab"
                                        accessibilityState={{ selected }}
                                        key={label}
                                        onPress={() => selectProfileTab(index)}
                                        style={styles.underlineTabButton}>
                                        <Text style={[styles.underlineTabText, {
                                            color: selected ? theme.themeColor : theme.black.third,
                                        }]}>
                                            {label}
                                        </Text>
                                    </ScalePressable>
                                );
                            })}
                        </View>
                        <Animated.View
                            pointerEvents="none"
                            style={[styles.underlineTabIndicator, {
                                backgroundColor: theme.themeColor,
                                transform: [{ translateX: activeProfilePage ? '200%' : '0%' }],
                                transitionProperty: 'transform',
                                transitionDuration: reducedMotion ? 0 : 210,
                                transitionTimingFunction: 'ease-out',
                            }]}
                        />
                    </View>
                ) : null}
                {isLoadingProfile ? (
                    <View style={styles.loadingProfile}>
                        <ActivityIndicator color={theme.themeColor} />
                        <Text
                            style={[
                                styles.loadingText,
                                { color: theme.black.third },
                            ]}>
                            {t('正在載入個人資料…')}
                        </Text>
                    </View>
                ) : profileError ? (
                    <View
                        style={[
                            styles.notice,
                            { backgroundColor: theme.tonal.unread15 },
                        ]}>
                        <PhosphorFeatureIcon
                            weight="regular"
                            name="info"
                            size={scale(18)}
                            color={theme.unread}
                        />
                        <Text
                            style={[
                                styles.noticeText,
                                { color: theme.black.second },
                            ]}>
                            {t('無法取得這個 Harbor 個人資料，請稍後再試。')}
                        </Text>
                    </View>
                ) : (
                    <>
                        {!isEditing ? (
                            <>
                                <ProfileTabPager
                                    pagerRef={profilePagerRef}
                                    activePage={activeProfilePage}
                                    onPageSelected={handleProfilePageSelected}>
                                    <View key="info" style={styles.infoPage}>
                                        <View
                                            style={[
                                                styles.list,
                                                theme.viewShadow,
                                                { backgroundColor: theme.white },
                                            ]}>
                                            {publicInfoItems.map((item, index) => {
                                                const iconToneColor =
                                                    theme.featureIconTones?.[item.tone]
                                                        ?.foreground ||
                                                    theme.themeColor;
                                                const adding = !item.value && !!item.add;
                                                const content = (
                                                    <>
                                                        <View style={styles.rowIconWrap}>
                                                            <PhosphorFeatureIcon
                                                                color={iconToneColor}
                                                                name={item.icon}
                                                                size={scale(20)}
                                                                weight="duotone"
                                                            />
                                                        </View>
                                                        <View style={styles.listText}>
                                                            {!adding ? (
                                                                <Text style={[styles.listLabel, { color: theme.black.third }]}>
                                                                    {item.label}
                                                                </Text>
                                                            ) : null}
                                                            <Text style={[styles.listValue, {
                                                                color: item.link || adding ? theme.themeColor : theme.black.main,
                                                            }]}>
                                                                {adding ? item.add : item.value}
                                                            </Text>
                                                        </View>
                                                    </>
                                                );

                                                return (
                                                    <React.Fragment key={item.key}>
                                                        {item.link || adding ? (
                                                            <ScalePressable
                                                                accessibilityRole={adding ? 'button' : 'link'}
                                                                onPress={() => {
                                                                    trigger();
                                                                    if (adding) {
                                                                        setMode('edit');
                                                                        return;
                                                                    }
                                                                    logToFirebase('funcUse', { funcName: 'harbor_profile_website' });
                                                                    openLink({
                                                                        URL: item.link,
                                                                        mode: 'fullScreen',
                                                                    });
                                                                }}
                                                                style={styles.listRow}>
                                                                {content}
                                                                {adding ? (
                                                                    <PhosphorFeatureIcon weight="regular" name="caret-right" size={scale(15)} color={theme.black.third} />
                                                                ) : null}
                                                            </ScalePressable>
                                                        ) : (
                                                            <View style={styles.listRow}>
                                                                {content}
                                                            </View>
                                                        )}
                                                        {index <
                                                        publicInfoItems.length - 1 ? (
                                                            <View
                                                                style={[
                                                                    styles.divider,
                                                                    {
                                                                        backgroundColor:
                                                                            theme.featuresScreen
                                                                                ?.divider ||
                                                                            theme.themeColorUltraLight,
                                                                    },
                                                                ]}
                                                            />
                                                        ) : null}
                                                    </React.Fragment>
                                                );
                                            })}
                                        </View>
                                        {activityItems.length ? (
                                            <View>
                                                <Text style={[styles.activityTitle, { color: theme.black.third }]}>
                                                    {t('論壇活動')}
                                                </Text>
                                                <View style={[styles.list, theme.viewShadow, { backgroundColor: theme.white }]}>
                                                    {activityItems.map((item, index) => (
                                                        <View key={item.key} style={[styles.activityRow, index > 0 && {
                                                            borderTopColor: theme.featuresScreen.divider,
                                                            borderTopWidth: StyleSheet.hairlineWidth,
                                                        }]}>
                                                            <Text style={[styles.listValue, styles.listText, { color: theme.black.main }]}>
                                                                {t(item.label)}
                                                            </Text>
                                                            <Text style={[styles.listValue, { color: theme.black.second }]}>
                                                                {item.value}
                                                            </Text>
                                                        </View>
                                                    ))}
                                                </View>
                                            </View>
                                        ) : null}
                                    </View>
                                    <View
                                        key="badges"
                                        style={[
                                            styles.list,
                                            theme.viewShadow,
                                            { backgroundColor: theme.white },
                                        ]}>
                                        {badgeRows.length ? (
                                            badgeRows.map(
                                                (badge, index) => (
                                                    <React.Fragment key={badge.id}>
                                                        <ScalePressable
                                                            accessibilityRole="button"
                                                            onPress={() => {
                                                                trigger();
                                                                setSelectedBadgeId(badge.id);
                                                            }}
                                                            style={styles.badgeRow}>
                                                            <ProfileMedal active={activeProfilePage === 1} index={index}>
                                                                <HarborBadgeIcon
                                                                    badge={badge}
                                                                    compact
                                                                />
                                                            </ProfileMedal>
                                                            <View
                                                                style={styles.listText}>
                                                                <View style={styles.badgeHeading}>
                                                                    <Text style={[styles.badgeName, { color: theme.black.main }]}>
                                                                        {badge.name}
                                                                    </Text>
                                                                    <Text style={[styles.badgeDate, { color: theme.black.third }]}>
                                                                        {badge.dateLabel}
                                                                    </Text>
                                                                </View>
                                                                <Text
                                                                    style={[
                                                                        styles.badgeDescription,
                                                                        {
                                                                            color: theme
                                                                                .black
                                                                                .third,
                                                                        },
                                                                    ]}>
                                                                    {badge.description ||
                                                                        t(
                                                                            'Harbor 社群徽章',
                                                                        )}
                                                                </Text>
                                                            </View>
                                                        </ScalePressable>
                                                        {index < badgeRows.length - 1 ? (
                                                            <View
                                                                style={[
                                                                    styles.divider,
                                                                    {
                                                                        backgroundColor:
                                                                            theme
                                                                                .featuresScreen
                                                                                ?.divider ||
                                                                            theme.themeColorUltraLight,
                                                                    },
                                                                ]}
                                                            />
                                                        ) : null}
                                                    </React.Fragment>
                                                ),
                                            )
                                        ) : (
                                            <Text
                                                style={[
                                                    styles.emptyListText,
                                                    { color: theme.black.third },
                                                ]}>
                                                {areBadgesVisible
                                                    ? t('沒有公開成就')
                                                    : t(
                                                          '這位用戶的成就目前不可見。',
                                                      )}
                                            </Text>
                                        )}
                                    </View>
                                </ProfileTabPager>
                            </>
                        ) : (
                            <>
                                <View style={styles.editIdentityRow}>
                                    <View style={styles.editAvatarWrap}>
                                        <Image
                                            source={
                                                viewedUser?.avatarUrl
                                                    ? { uri: viewedUser.avatarUrl }
                                                    : AVATAR_SOURCE
                                            }
                                            style={styles.editAvatar}
                                            contentFit="cover"
                                        />
                                    </View>
                                    <View style={styles.editIdentityText}>
                                        <Text
                                            numberOfLines={1}
                                            style={[
                                                styles.editIdentityName,
                                                { color: theme.black.main },
                                            ]}>
                                            {viewedUser?.displayName || username}
                                        </Text>
                                        {profile.canEdit ? (
                                            <ScalePressable
                                                accessibilityLabel={t('更換頭像')}
                                                accessibilityRole="button"
                                                disabled={
                                                    isSaving ||
                                                    isUpdatingAvatar ||
                                                    isUpdatingUsername
                                                }
                                                onPress={handleAvatarPress}
                                                style={styles.editAvatarAction}>
                                                {isUpdatingAvatar ? (
                                                    <ActivityIndicator
                                                        color={theme.themeColor}
                                                        size="small"
                                                    />
                                                ) : (
                                                    <Text
                                                        style={[
                                                            styles.editAvatarActionText,
                                                            {
                                                                color: theme.themeColor,
                                                            },
                                                        ]}>
                                                        {t('更換頭像')}
                                                    </Text>
                                                )}
                                            </ScalePressable>
                                        ) : null}
                                    </View>
                                </View>

                                {!profile.canEdit ? (
                                    <View
                                        style={[
                                            styles.notice,
                                            {
                                                backgroundColor:
                                                    theme.tonal.unread15,
                                            },
                                        ]}>
                                        <PhosphorFeatureIcon
                                            weight="regular"
                                            name="info"
                                            size={scale(18)}
                                            color={theme.unread}
                                        />
                                        <Text
                                            style={[
                                                styles.noticeText,
                                                { color: theme.black.second },
                                            ]}>
                                            {t('目前無法在 App 內編輯這個 Harbor 個人資料。')}
                                        </Text>
                                    </View>
                                ) : null}

                                <View
                                    style={[
                                        styles.formCard,
                                        theme.viewShadow,
                                        { backgroundColor: theme.white },
                                    ]}>
                                    <View style={styles.field}>
                                        <Text
                                            style={[
                                                styles.fieldLabel,
                                                { color: theme.black.third },
                                            ]}>
                                            {t('使用者名稱')}
                                        </Text>
                                        <View style={styles.usernameField}>
                                            <Text
                                                numberOfLines={1}
                                                style={[
                                                    styles.usernameFieldText,
                                                    { color: theme.black.main },
                                                ]}>
                                                @{username}
                                            </Text>
                                            {profile.canEditUsername ? (
                                                <ScalePressable
                                                    accessibilityLabel={t('修改使用者名稱')}
                                                    accessibilityRole="button"
                                                    disabled={
                                                        isSaving ||
                                                        isUpdatingAvatar ||
                                                        isUpdatingUsername
                                                    }
                                                    hitSlop={scale(6)}
                                                    onPress={() => {
                                                        trigger();
                                                        setIsUsernameEditorVisible(true);
                                                    }}
                                                    style={styles.usernameEditButton}>
                                                    <PhosphorFeatureIcon
                                                        weight="regular"
                                                        color={theme.themeColor}
                                                        name="pencil-simple"
                                                        size={scale(16)}
                                                    />
                                                </ScalePressable>
                                            ) : null}
                                        </View>
                                        <Text
                                            style={[
                                                styles.fieldHint,
                                                { color: theme.black.third },
                                            ]}>
                                            {profile.canEditUsername
                                                ? t('目前可以修改；儲存前會檢查名稱是否可用。')
                                                : t('目前無法修改；是否可以更改由 Harbor 的站點時限與登入設定決定。')}
                                        </Text>
                                    </View>

                                    <View
                                        style={[
                                            styles.formDivider,
                                            {
                                                backgroundColor:
                                                    theme.featuresScreen?.divider ||
                                                    theme.themeColorUltraLight,
                                            },
                                        ]}
                                    />

                                    <View style={styles.field}>
                                        <Text
                                            style={[
                                                styles.fieldLabel,
                                                { color: theme.black.third },
                                            ]}>
                                            {t('工作狀態')}
                                        </Text>
                                        {canEditWorkStatus && !isSaving ? (
                                            <MenuView
                                                actions={workStatusActions}
                                                onOpenMenu={() => trigger()}
                                                onPressAction={event => {
                                                    trigger();
                                                    setWorkStatus(
                                                        event.nativeEvent.event,
                                                    );
                                                }}
                                                shouldOpenOnLongPress={false}>
                                                <View
                                                    accessible
                                                    accessibilityRole="button"
                                                    style={styles.select}>
                                                    <Text
                                                        style={[
                                                            styles.selectText,
                                                            {
                                                                color: workStatus
                                                                    ? theme.black.main
                                                                    : theme.black.third,
                                                            },
                                                        ]}>
                                                        {workStatus ||
                                                            t('請選擇工作狀態')}
                                                    </Text>
                                                    <PhosphorFeatureIcon
                                                        weight="regular"
                                                        name="caret-down"
                                                        size={scale(17)}
                                                        color={theme.black.third}
                                                    />
                                                </View>
                                            </MenuView>
                                        ) : (
                                            <View style={styles.select}>
                                                {isLoadingMetadata ? (
                                                    <ActivityIndicator
                                                        size="small"
                                                        color={theme.themeColor}
                                                    />
                                                ) : (
                                                    <Text
                                                        style={[
                                                            styles.selectText,
                                                            {
                                                                color: theme.black.third,
                                                            },
                                                        ]}>
                                                        {workStatus ||
                                                            t('暫時無法取得')}
                                                    </Text>
                                                )}
                                            </View>
                                        )}
                                        {metadataError ? (
                                            <Text
                                                style={[
                                                    styles.fieldHint,
                                                    { color: theme.unread },
                                                ]}>
                                                {t('工作狀態選項載入失敗，可稍後重試或使用 Harbor Web。')}
                                            </Text>
                                        ) : null}
                                    </View>

                                    <View
                                        style={[
                                            styles.formDivider,
                                            {
                                                backgroundColor:
                                                    theme.featuresScreen?.divider ||
                                                    theme.themeColorUltraLight,
                                            },
                                        ]}
                                    />

                                    <ProfileTextField
                                        editable={
                                            Boolean(profile.canChangeBio) &&
                                            !isSaving
                                        }
                                        label={t('個人簡介')}
                                        multiline
                                        onChangeText={setBio}
                                        placeholder={t('介紹一下自己')}
                                        textAlignVertical="top"
                                        value={bio}
                                    />

                                    <View
                                        style={[
                                            styles.formDivider,
                                            {
                                                backgroundColor:
                                                    theme.featuresScreen?.divider ||
                                                    theme.themeColorUltraLight,
                                            },
                                        ]}
                                    />

                                    <ProfileTextField
                                        editable={
                                            Boolean(
                                                profile.canChangeLocation,
                                            ) && !isSaving
                                        }
                                        label={t('地點')}
                                        onChangeText={setLocation}
                                        placeholder={t('你所在的城市或地區')}
                                        returnKeyType="next"
                                        value={location}
                                    />

                                    <View
                                        style={[
                                            styles.formDivider,
                                            {
                                                backgroundColor:
                                                    theme.featuresScreen?.divider ||
                                                    theme.themeColorUltraLight,
                                            },
                                        ]}
                                    />

                                    <ProfileTextField
                                        autoCapitalize="none"
                                        autoCorrect={false}
                                        editable={
                                            Boolean(
                                                profile.canChangeWebsite,
                                            ) && !isSaving
                                        }
                                        keyboardType="url"
                                        label={t('個人網站')}
                                        onChangeText={setWebsite}
                                        placeholder="https://"
                                        returnKeyType="done"
                                        value={website}
                                    />
                                </View>
                            </>
                        )}
                    </>
                )}

                <SheetActionButton
                    style={showProfile && styles.webButton}
                    variant="tonal"
                    accessibilityRole="link"
                    label={isEditing ? t('在 Harbor Web 編輯更多資料') : t('在 Harbor Web 查看個人資料')}
                    leadingIcon={<AnimatedActionIcon name="open" size={scale(17)} color={theme.accentForeground} />}
                    disabled={isLoadingProfile || !!profileError}
                    onPress={isEditing ? openHarborProfileSettings : openHarborProfile}
                />
            </ProfileScrollView>
            {shareAvatar ? (
                <ProfileAvatarLayer
                    userId={user.id}
                    returnFrame={entered ? route.params?.avatarFrame : undefined}
                    source={avatarSource}
                    scrollY={scrollY}
                    miniFrame={miniFrame}
                    headerHeight={headerHeight}
                />
            ) : null}
            <ProfileBadgeSheet
                badge={badgeRows.find(badge => badge.id === selectedBadgeId)}
                onClose={() => setSelectedBadgeId(null)}
            />
            {isEditing ? <KeyboardToolbar /> : null}
            <HarborUsernameEditorModal
                currentUsername={username}
                isSubmitting={isUpdatingUsername}
                maxLength={maxUsernameLength}
                minLength={minUsernameLength}
                onClose={() => setIsUsernameEditorVisible(false)}
                onSubmit={handleUsernameSubmit}
                userId={viewedUser?.id}
                visible={isUsernameEditorVisible}
            />
            <HarborAvatarPickerModal
                avatars={selectableAvatars}
                canUpload={canUploadCustomAvatar}
                isLoading={isLoadingMetadata}
                isSubmitting={isUpdatingAvatar}
                onClose={handleCloseAvatarPicker}
                onConfirm={handleConfirmAvatar}
                onSelect={handleSelectAvatar}
                onUpload={handleUploadAvatar}
                selectedAvatar={pendingAvatar}
                visible={isAvatarPickerVisible}
            />
        </View>
    );
};

const styles = StyleSheet.create({
    headerBackButton: {
        width: scale(34),
        height: scale(34),
        borderRadius: scale(17),
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerActionButton: {
        minHeight: verticalScale(30),
        borderRadius: scale(999),
        paddingHorizontal: scale(12),
        alignItems: 'center',
        justifyContent: 'center',
    },
    headerActionText: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '650',
    },
    container: {
        flex: 1,
    },
    content: {
        paddingHorizontal: scale(14),
        paddingTop: verticalScale(12),
        paddingBottom: verticalScale(36),
        gap: verticalScale(14),
    },
    profilePager: {
        marginHorizontal: scale(-14),
        marginTop: verticalScale(14) - PROFILE_PAGER_SHADOW_SPACE,
        marginBottom: -PROFILE_PAGER_SHADOW_SPACE,
    },
    profilePagerPageContent: {
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        paddingHorizontal: scale(14),
        paddingVertical: PROFILE_PAGER_SHADOW_SPACE,
    },
    previewContent: {
        paddingTop: 0,
        gap: 0,
    },
    infoPage: {
        gap: verticalScale(14),
    },
    webButton: {
        marginTop: verticalScale(14),
    },
    activityTitle: {
        ...uiStyle.defaultText,
        marginLeft: scale(14),
        marginBottom: verticalScale(6),
        fontSize: scale(11.5),
    },
    activityRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
        marginHorizontal: scale(14),
        paddingVertical: verticalScale(12),
    },
    loadingProfile: {
        minHeight: verticalScale(180),
        alignItems: 'center',
        justifyContent: 'center',
        gap: verticalScale(10),
    },
    loadingText: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
    },
    underlineTabs: {
        borderBottomWidth: StyleSheet.hairlineWidth,
        marginHorizontal: scale(-14),
    },
    underlineTabRow: {
        flexDirection: 'row',
    },
    underlineTabButton: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: verticalScale(11),
        position: 'relative',
    },
    underlineTabText: {
        ...uiStyle.defaultText,
        fontSize: scale(12.5),
        fontWeight: '680',
    },
    underlineTabIndicator: {
        position: 'absolute',
        bottom: 0,
        left: '12.5%',
        width: '25%',
        height: verticalScale(2.5),
        borderRadius: scale(999),
    },
    list: {
        borderRadius: scale(16),
        overflow: 'hidden',
    },
    listRow: {
        minHeight: verticalScale(56),
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(12),
        paddingHorizontal: scale(14),
        paddingVertical: verticalScale(10),
    },
    rowIconWrap: {
        width: scale(24),
        height: scale(24),
        alignItems: 'center',
        justifyContent: 'center',
    },
    listText: {
        flex: 1,
        minWidth: 0,
    },
    listLabel: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        marginBottom: verticalScale(3),
    },
    listValue: {
        ...uiStyle.defaultText,
        fontSize: scale(13),
        lineHeight: scale(19),
    },
    divider: {
        height: StyleSheet.hairlineWidth,
        marginLeft: scale(44),
    },
    metrics: {
        borderRadius: scale(14),
        flexDirection: 'row',
        flexWrap: 'wrap',
        paddingHorizontal: scale(6),
        paddingVertical: verticalScale(8),
    },
    metric: {
        width: '33.333%',
        minHeight: verticalScale(68),
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: scale(8),
        paddingHorizontal: scale(3),
        paddingVertical: verticalScale(7),
    },
    metricValue: {
        ...uiStyle.defaultText,
        fontSize: scale(18),
        fontWeight: '760',
        textAlign: 'center',
    },
    metricLabel: {
        ...uiStyle.defaultText,
        fontSize: scale(9),
        lineHeight: verticalScale(13),
        textAlign: 'center',
        marginTop: verticalScale(4),
    },
    sectionHint: {
        ...uiStyle.defaultText,
        fontSize: scale(9),
        paddingHorizontal: scale(4),
    },
    badgeRow: {
        minHeight: verticalScale(68),
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(12),
        paddingHorizontal: scale(14),
        paddingVertical: verticalScale(9),
    },
    badgeHeading: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: scale(8),
    },
    badgeDate: {
        ...uiStyle.defaultText,
        fontSize: scale(10),
        fontVariant: ['tabular-nums'],
    },
    badgeName: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(11),
        fontWeight: '680',
    },
    badgeSheet: {
        padding: scale(20),
        gap: verticalScale(9),
    },
    badgeEmblem: {
        alignSelf: 'center',
        marginBottom: verticalScale(4),
    },
    badgeTitle: {
        ...uiStyle.defaultText,
        fontSize: scale(20),
        fontWeight: '700',
        textAlign: 'center',
    },
    badgeTime: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        textAlign: 'center',
    },
    badgeDetails: {
        ...uiStyle.defaultText,
        fontSize: scale(14),
        lineHeight: scale(21),
        textAlign: 'center',
        marginVertical: verticalScale(10),
    },
    badgeDescription: {
        ...uiStyle.defaultText,
        fontSize: scale(9),
        lineHeight: verticalScale(13),
        marginTop: verticalScale(3),
    },
    emptyListText: {
        ...uiStyle.defaultText,
        fontSize: scale(11),
        textAlign: 'center',
        paddingHorizontal: scale(14),
        paddingVertical: verticalScale(22),
    },
    notice: {
        borderRadius: scale(14),
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
        paddingHorizontal: scale(13),
        paddingVertical: verticalScale(11),
    },
    noticeText: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(11),
        lineHeight: verticalScale(16),
    },
    editIdentityRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(12),
        paddingHorizontal: scale(4),
        paddingVertical: verticalScale(4),
    },
    editAvatarWrap: {
        width: scale(56),
        height: scale(56),
        borderRadius: scale(28),
        overflow: 'hidden',
    },
    editAvatar: {
        width: scale(56),
        height: scale(56),
        borderRadius: scale(28),
    },
    editIdentityText: {
        flex: 1,
        minWidth: 0,
        gap: verticalScale(3),
    },
    editIdentityName: {
        ...uiStyle.defaultText,
        fontSize: scale(16),
        fontWeight: '720',
    },
    editAvatarAction: {
        alignSelf: 'flex-start',
        paddingVertical: verticalScale(2),
    },
    editAvatarActionText: {
        ...uiStyle.defaultText,
        fontSize: scale(12),
        fontWeight: '620',
    },
    formCard: {
        borderRadius: scale(16),
        overflow: 'hidden',
    },
    formDivider: {
        height: StyleSheet.hairlineWidth,
        marginLeft: scale(14),
    },
    field: {
        gap: verticalScale(4),
        paddingHorizontal: scale(14),
        paddingVertical: verticalScale(11),
    },
    fieldLabel: {
        ...uiStyle.defaultText,
        fontSize: scale(10.5),
        fontWeight: '600',
    },
    input: {
        ...uiStyle.defaultText,
        minHeight: verticalScale(28),
        fontSize: scale(13),
        paddingHorizontal: 0,
        paddingVertical: verticalScale(2),
    },
    usernameField: {
        minHeight: verticalScale(28),
        flexDirection: 'row',
        alignItems: 'center',
        gap: scale(8),
        paddingVertical: verticalScale(2),
    },
    usernameFieldText: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(13),
        fontWeight: '500',
    },
    usernameEditButton: {
        width: scale(28),
        height: scale(28),
        borderRadius: scale(14),
        alignItems: 'center',
        justifyContent: 'center',
    },
    multilineInput: {
        minHeight: verticalScale(72),
    },
    select: {
        minHeight: verticalScale(28),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingVertical: verticalScale(2),
    },
    selectText: {
        ...uiStyle.defaultText,
        flex: 1,
        fontSize: scale(13),
        fontWeight: '500',
    },
    fieldHint: {
        ...uiStyle.defaultText,
        fontSize: scale(9.5),
        lineHeight: verticalScale(13),
        marginTop: verticalScale(2),
    },
});

export default withHarborAvatarBoundary(HarborProfilePage);
