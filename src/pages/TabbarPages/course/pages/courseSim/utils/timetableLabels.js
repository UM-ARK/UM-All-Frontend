export const getTimetableMeetingLabel = course => {
    const type = course['Lecture / Lab']?.trim() || course.importedMeetingType || '';
    return /^lecture$/i.test(type) ? '' : type;
};

export const getTimetableSectionLabel = course => {
    const type = getTimetableMeetingLabel(course);
    return type ? `${course.Section} · ${type}` : course.Section;
};
