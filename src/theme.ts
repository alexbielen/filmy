import { computed, ref, watch } from 'vue'

// index.html applies the same rule before the page draws, so it never flashes the wrong colors.
const KEY = 'theme'
const device = matchMedia('(prefers-color-scheme: dark)')
const deviceIsDark = ref(device.matches)
device.addEventListener('change', (e) => { deviceIsDark.value = e.matches })

function saved() {
  try { return localStorage.getItem(KEY) } catch { return null }
}
/** What the visitor picked with the toggle, or null to follow their device. */
const choice = ref(saved())

export const night = computed(() =>
  choice.value === 'dark' || choice.value === 'light' ? choice.value === 'dark' : deviceIsDark.value)

export function toggleNight() {
  const dark = !night.value
  // Switching back to what the device uses means following the device again.
  choice.value = dark === deviceIsDark.value ? null : dark ? 'dark' : 'light'
  try {
    if (choice.value) localStorage.setItem(KEY, choice.value)
    else localStorage.removeItem(KEY)
  } catch { /* Storage can be blocked; the choice then lasts until the page closes. */ }
}

watch(night, (dark) => {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#17150c' : '#ffe03d')
}, { immediate: true })
