// Shared by the "Report found item" and "Edit item" pages.
import { api, escapeHtml, loadLookups, options, showMessage, today } from './common.js';

export async function setupItemForm(form, item = null) {
  const { categories, locations } = await loadLookups();
  form.categoryId.innerHTML = options(categories, item?.category_id, 'Choose a category');
  form.locationId.innerHTML = options(locations, item?.location_id, 'Choose a location');
  const customLocationField = form.querySelector('#custom-location-field');
  const updateCustomLocationField = () => {
    const isOtherLocation = form.locationId.selectedOptions[0]?.textContent === 'Other / not listed';
    customLocationField.hidden = !isOtherLocation;
    form.locationDetails.required = isOtherLocation;
    form.locationDetails.disabled = !isOtherLocation;
    if (!isOtherLocation) form.locationDetails.value = '';
  };
  form.locationId.addEventListener('change', updateCustomLocationField);
  const questionFields = form.querySelector('#private-questions');
  const privateAnswersInput = form.querySelector('[name="privateAnswers"]');
  const answersByQuestion = new Map((item?.private_answers ?? []).map(({ question, answer }) => [question, answer]));
  let renderedQuestions = [];
  const selectedCategory = () => categories.find((category) => String(category.id) === form.categoryId.value);
  const rememberCurrentAnswers = () => {
    const fields = [...questionFields.querySelectorAll('[data-private-answer]')];
    renderedQuestions.forEach((question, index) => answersByQuestion.set(question, fields[index]?.value ?? ''));
  };
  const syncPrivateAnswers = () => {
    const category = selectedCategory();
    privateAnswersInput.value = JSON.stringify(category ? category.questions.map((question) => answersByQuestion.get(question) ?? '') : []);
  };
  const renderPrivateQuestions = () => {
    rememberCurrentAnswers();
    const category = selectedCategory();
    renderedQuestions = category?.questions ?? [];
    questionFields.innerHTML = category
      ? category.questions.map((question) => `
          <label class="field">${escapeHtml(question)}
            <span class="text-xs font-normal text-muted">Optional; leave blank if unknown. Only staff can see your answer.</span>
            <textarea class="input" data-private-answer rows="2" maxlength="300"></textarea>
          </label>`).join('')
      : '<p class="text-sm text-muted">Choose a category to see its private verification questions.</p>';
    if (category) {
      [...questionFields.querySelectorAll('[data-private-answer]')].forEach((field, index) => {
        field.value = answersByQuestion.get(category.questions[index]) ?? '';
      });
    }
    syncPrivateAnswers();
  };
  form.categoryId.onchange = renderPrivateQuestions;
  questionFields.oninput = () => {
    rememberCurrentAnswers();
    syncPrivateAnswers();
  };
  renderPrivateQuestions();
  if (item?.location_id && !locations.some((location) => String(location.id) === String(item.location_id))) {
    const currentLocation = document.createElement('option');
    currentLocation.value = item.location_id;
    currentLocation.textContent = `${item.location} (current location)`;
    currentLocation.selected = true;
    form.locationId.append(currentLocation);
  }
  form.dateFound.max = today();
  form.dateFound.value = item?.date_found ?? today();
  if (item) {
    form.title.value = item.title;
    form.description.value = item.description;
    form.privateDetails.value = item.private_details ?? '';
    form.locationDetails.value = item.location_details ?? '';
  }
  updateCustomLocationField();
}

// Checks the form in the browser first (the server checks again).
export function reportItemFormValidity(form) {
  const validations = [
    [form.title, form.title.value.trim().length < 3, 'Enter an item name with at least 3 characters.'],
    [form.categoryId, !form.categoryId.value, 'Choose a category.'],
    [form.locationId, !form.locationId.value, 'Choose the location where it was found.'],
    [form.locationDetails, form.locationDetails.required && !form.locationDetails.value.trim(), 'Enter the specific location where it was found.'],
    [form.dateFound, form.dateFound.value > today(), 'Date found cannot be in the future.'],
    [form.description, form.description.value.trim().length < 10, 'Description must be at least 10 characters.']
  ];
  const file = form.photo.files[0];
  validations.push([form.photo, file && file.size > 3 * 1024 * 1024, 'Photo must be 3 MB or smaller.']);
  validations.forEach(([field, invalid, message]) => field.setCustomValidity(invalid ? message : ''));
  return form.reportValidity();
}

export async function submitItemForm(form, { method, url }) {
  const message = form.querySelector('#message');
  if (!reportItemFormValidity(form)) return null;
  const button = form.querySelector('button[type=submit]');
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    return await api(url, { method, form: new FormData(form) });
  } catch (err) {
    showMessage(message, err.details ? err.details.join(' ') : err.message);
    return null;
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}
