const count = Number(process.env.GIT_CONFIG_COUNT) || 0

/**
 * Windows stops at 260 characters for a whole path, unless git is told that longer
 * is fine. This tells every git below it, without changing anyone's settings.
 */
export const LONG_PATHS = {
  GIT_CONFIG_COUNT: String(count + 1),
  [`GIT_CONFIG_KEY_${count}`]: 'core.longpaths',
  [`GIT_CONFIG_VALUE_${count}`]: 'true',
}
