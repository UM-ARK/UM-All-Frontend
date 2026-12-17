export const normaliseMajor = value =>
    String(value || '').trim().toUpperCase().replace(/\s*-\s*/g, '-').replace(/^-/, '');

export const missingFaculty = value => /^[A-Z]+\d{2}(?:-|$)/.test(normaliseMajor(value));
