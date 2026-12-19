import { createGeneralTools, loadEnabledGeneralTools } from './generalTools'
import { createWordTools, loadEnabledWordTools } from './wordTools'

export function getActiveTools() {
  // Freigaben bei jedem Aufruf frisch lesen, auch nach Rueckkehr aus den Einstellungen (keep-alive).
  return [...createGeneralTools(loadEnabledGeneralTools), ...createWordTools(loadEnabledWordTools)]
}
