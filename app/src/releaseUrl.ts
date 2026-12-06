/** The fork tags every release with an f before any beta suffix: 0.14.2-rc2 is v0.14.2f-rc2. */
export function releaseTagUrl(version: string): string {
  const dash = version.indexOf('-')
  const tag = dash < 0 ? `${version}f` : `${version.slice(0, dash)}f${version.slice(dash)}`
  return `https://github.com/ilelly2/tennoscope/releases/tag/v${tag}`
}
