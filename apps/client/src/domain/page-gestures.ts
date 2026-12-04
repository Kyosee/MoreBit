let installed = false
export function installPageGestures() {
  if (installed || typeof document === 'undefined') return
  installed = true
  const allowImage = (target: EventTarget | null) => target instanceof Element && !!target.closest('[data-image-zoom], uni-movable-area, uni-preview-image, .uni-image-preview')
  document.addEventListener('touchmove', event => {
    if (event.touches.length > 1 && !allowImage(event.target) && event.cancelable) event.preventDefault()
  }, { passive: false })
  for (const name of ['gesturestart', 'gesturechange']) document.addEventListener(name, event => {
    if (!allowImage(event.target) && event.cancelable) event.preventDefault()
  }, { passive: false })
}
