const page = document.querySelector('.architecture-page');
const themeToggle = document.getElementById('theme-toggle');

themeToggle.addEventListener('click', () => {
  const isLight = page.dataset.theme === 'light';
  page.dataset.theme = isLight ? 'dark' : 'light';
  themeToggle.textContent = isLight ? 'Switch to light mode' : 'Switch to dark mode';
  themeToggle.setAttribute('aria-pressed', String(!isLight));
});
