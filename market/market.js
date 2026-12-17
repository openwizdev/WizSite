for (const image of document.querySelectorAll('.market-wizzes img')) {
  const button = document.createElement('button');
  button.type = 'button';
  image.replaceWith(button);
  button.append(image);
  button.addEventListener('click', () => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    image.animate([
      { transform: 'translateY(0)' },
      { transform: 'translateY(-12%) rotate(-7deg)' },
      { transform: 'translateY(0)' },
    ], { duration: 360, easing: 'ease-out' });
  });
}
