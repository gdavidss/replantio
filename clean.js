// Keyboard equivalent of the existing About click handler.
document.querySelector('.brand').addEventListener('keydown', event => {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault();
    event.currentTarget.click();
  }
});
