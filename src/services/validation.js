// Input validation for every POST/PUT. Each function returns clean values or throws a 400 HttpError.
import { badRequest } from '../utils/httpError.js';
import { isBlank } from '../utils/text.js';
import { daysBetween } from '../utils/dates.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ID_NUMBER_RE = /^[A-Za-z0-9-]{4,20}$/;
export const SELF_REGISTER_ROLES = ['student', 'faculty'];

function fail(errors) {
  if (errors.length > 0) throw badRequest(errors[0], errors);
}

const trimmed = (v) => (typeof v === 'string' ? v.trim() : '');
const toPositiveInt = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function validateRegister(body = {}) {
  const errors = [];
  const name = trimmed(body.name);
  const email = trimmed(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  const role = trimmed(body.role);
  const idNumber = trimmed(body.idNumber);

  if (name.length < 2 || name.length > 80) errors.push('Name must be 2 to 80 characters.');
  if (!EMAIL_RE.test(email)) errors.push('Enter a valid email address.');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.push('Password must be at least 8 characters with a letter and a number.');
  }
  if (!SELF_REGISTER_ROLES.includes(role)) errors.push('Role must be student or faculty.');
  if (!ID_NUMBER_RE.test(idNumber)) errors.push('ID number must be 4 to 20 letters, numbers or dashes.');
  fail(errors);
  return { name, email, password, role, idNumber };
}

export function validateLogin(body = {}) {
  const email = trimmed(body.email).toLowerCase();
  const password = typeof body.password === 'string' ? body.password : '';
  if (!email || !password) throw badRequest('Email and password are required.');
  return { email, password };
}

export function validateProfile(body = {}, role) {
  const errors = [];
  const name = trimmed(body.name);
  const email = trimmed(body.email).toLowerCase();
  const idNumber = trimmed(body.idNumber);

  if (name.length < 2 || name.length > 80) errors.push('Name must be 2 to 80 characters.');
  if (!EMAIL_RE.test(email)) errors.push('Enter a valid email address.');
  if ((role !== 'staff' || idNumber) && !ID_NUMBER_RE.test(idNumber)) {
    errors.push('ID number must be 4 to 20 letters, numbers or dashes.');
  }
  fail(errors);
  return { name, email, idNumber: idNumber || null };
}

export function validatePasswordChange(body = {}) {
  const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
  const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
  const errors = [];

  if (!currentPassword) errors.push('Enter your current password.');
  if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    errors.push('New password must be at least 8 characters with a letter and a number.');
  }
  fail(errors);
  return { currentPassword, newPassword };
}

export function validateItemInput(body = {}, now = new Date(), questions = null, isOtherLocation = false) {
  const errors = [];
  const title = trimmed(body.title);
  const description = trimmed(body.description);
  const privateDetails = trimmed(body.privateDetails);
  const locationDetails = trimmed(body.locationDetails);
  let privateAnswers = null;
  const categoryId = toPositiveInt(body.categoryId);
  const locationId = toPositiveInt(body.locationId);
  const dateFound = trimmed(body.dateFound);

  if (title.length < 3 || title.length > 100) errors.push('Title must be 3 to 100 characters.');
  if (description.length < 10 || description.length > 1000) errors.push('Description must be 10 to 1000 characters.');
  if (privateDetails.length > 500) errors.push('Private details must be 500 characters or fewer.');
  if (body.privateAnswers !== undefined) {
    let answers = body.privateAnswers;
    if (typeof answers === 'string') {
      try {
        answers = JSON.parse(answers);
      } catch {
        errors.push('Private answers must be valid JSON.');
        answers = [];
      }
    }
    if (!Array.isArray(answers)) {
      errors.push('Private answers must be a list.');
    } else {
      const cleanedAnswers = answers.map((answer) => {
        if (typeof answer !== 'string') {
          errors.push('Private answers must be text.');
          return '';
        }
        const cleaned = answer.trim();
        if (cleaned.length > 300) errors.push('Each private answer must be 300 characters or fewer.');
        return cleaned;
      });
      if (questions && cleanedAnswers.length !== questions.length) {
        errors.push(`Provide one private answer for each of the ${questions.length} category questions.`);
      } else if (questions) {
        privateAnswers = questions.map((question, index) => ({ question, answer: cleanedAnswers[index] }));
      }
    }
  }
  if (!categoryId) errors.push('Choose a category.');
  if (!locationId) errors.push('Choose the location where the item was found.');
  if (isOtherLocation && !locationDetails) errors.push('Enter the specific location where the item was found.');
  if (locationDetails.length > 160) errors.push('Location details must be 160 characters or fewer.');
  if (!isOtherLocation && locationDetails) errors.push('Select Other / not listed to enter a custom location.');

  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateFound) || Number.isNaN(new Date(dateFound).getTime())) {
    errors.push('Date found must be a valid date (YYYY-MM-DD).');
  } else if (new Date(`${dateFound}T00:00:00Z`) > now) {
    errors.push('Date found cannot be in the future.');
  } else if (daysBetween(`${dateFound}T00:00:00Z`, now) > 365) {
    errors.push('Date found cannot be more than a year ago.');
  }
  fail(errors);
  return {
    title,
    description,
    privateDetails: privateDetails || null,
    privateAnswers,
    categoryId,
    locationId,
    locationDetails: isOtherLocation ? locationDetails : null,
    dateFound
  };
}

// questions come from the item's category; one answer per question.
export function validateClaimInput(body = {}, questions = []) {
  const errors = [];
  const answers = Array.isArray(body.answers) ? body.answers : [];
  if (answers.length !== questions.length) {
    errors.push(`Answer all ${questions.length} ownership questions.`);
  }
  const cleaned = questions.map((question, i) => ({ question, answer: trimmed(answers[i]) }));
  cleaned.forEach(({ answer }, i) => {
    if (answers.length === questions.length && (answer.length < 2 || answer.length > 300)) {
      errors.push(`Answer ${i + 1} must be 2 to 300 characters.`);
    }
  });
  const lostDetails = trimmed(body.lostDetails);
  if (lostDetails.length > 300) errors.push('"Where and when you lost it" must be 300 characters or fewer.');
  fail(errors);
  return { answers: cleaned, lostDetails: lostDetails || null };
}

export function validateDecision(body = {}) {
  const decision = trimmed(body.decision);
  const notes = trimmed(body.notes);
  if (!['approve', 'reject'].includes(decision)) throw badRequest('Decision must be approve or reject.');
  if (decision === 'reject' && notes.length < 5) throw badRequest('Give a short reason (5+ characters) when rejecting.');
  if (notes.length > 300) throw badRequest('Notes must be 300 characters or fewer.');
  return { decision, notes: notes || null };
}

export function requireText(value, label) {
  if (isBlank(value)) throw badRequest(`${label} is required.`);
  return value.trim();
}
