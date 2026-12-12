// A failed hold is not resumable at mount. Restart at the requested destination, not at
// whichever source room the coordinator restored after rejecting the entry.
export function offerChartRetry(): void {
  if (typeof document === 'undefined' || document.getElementById('sg-entry-retry')) return;
  try {
    const d = document.createElement('dialog'),
      p = document.createElement('p');
    const retry = document.createElement('button');
    const ru = document.documentElement.lang.toLowerCase().startsWith('ru');
    d.id = 'sg-entry-retry';
    p.id = 'sg-entry-error';
    p.textContent = ru
      ? 'Не удалось открыть Георгиевский зал.'
      : 'St George’s Hall could not open.';
    d.setAttribute('aria-labelledby', p.id);
    retry.type = 'button';
    retry.textContent = ru ? 'Повторить' : 'Retry';
    retry.onclick = () => {
      if (!/^#\/throne(?:\?|$)/.test(location.hash))
        history.replaceState(history.state, '', '#/throne');
      location.reload();
    };
    d.onclose = () => d.remove();
    d.append(p, retry);
    document.body.append(d);
    if (typeof d.showModal === 'function') d.showModal();
    else d.open = true;
    retry.focus();
  } catch (error) {
    console.error('st-george: unable to display Retry', error);
  }
}
