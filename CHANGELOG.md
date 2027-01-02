# Change Log

<!-- markdownlint-disable line-length no-duplicate-heading -->

All notable changes to the `fujidana.spec-data` VS Code extension will be documented in this file.

## [Unreleased]

## [2.8.0] -- 2027-01-02

### Added

- Display parameter sets in DPPMCA files as tables. PR [#86](https://github.com/fujidana/vscode-spec-data/pull/86).

### Changed

- Overhaul the parsers. This includes many improvements in handling character-separated values (CSV) and fixed-width field formats. PR [#83](https://github.com/fujidana/vscode-spec-data/pull/83), [#85](https://github.com/fujidana/vscode-spec-data/pull/85), [#87](https://github.com/fujidana/vscode-spec-data/pull/87), [#90](https://github.com/fujidana/vscode-spec-data/pull/90).
  - Strings quoted with double quotation marks are now allowed in CSV files. [#90](https://github.com/fujidana/vscode-spec-data/pull/90).
  - Diagnostics for parsing errors and warnings are now more informative and accurate.
  - Improve the axis selection behavior for __spec__ screen output (fixed-width field formats exported by the _Code Lens_ feature of `fujidana.spev-log` extension). PR [#90](https://github.com/fujidana/vscode-spec-data/pull/90).
- Bump `plotly.js-cartesian-dist-min` dependency to 4.4.0.

### Fixed

- Fix an issue where the live preview panel title was not updated when selecting a file that fails to parse. PR [#82](https://github.com/fujidana/vscode-spec-data/pull/82).
- Fix an issue where the preview was not updated when a live preview was open and "Show Preview" command was executed on another file. PR [#81](https://github.com/fujidana/vscode-spec-data/pull/81).

### Security

- Restrict more configuration settings in untrusted workspaces.

## [2.7.1] -- 2026-12-08

### Changed

- Improve preview rendering performance for files containing multiple plots and remove the delay previously needed for restoring scroll position. PR [#80](https://github.com/fujidana/vscode-spec-data/pull/80).
- Bump `plotly.js-cartesian-dist-min` dependency to 4.3.1.

### Fixed

- Fix type of `spec-data.preview.reloadOnUpdate` setting, which was added in v2.7.0. PR [#79](https://github.com/fujidana/vscode-spec-data/pull/79).

## [2.7.0] -- 2026-12-07

### Added

- Enable to reload previews automatically when the source file is changed or saved. PR [#75](https://github.com/fujidana/vscode-spec-data/pull/75).
  - Add `spec-data.preview.reloadOnUpdate` setting to control this feature.
- Support XYZ data (i.e., three-column data) in CSV files for heatmaps. PR [#65](https://github.com/fujidana/vscode-spec-data/pull/65).

### Changed

- Restructure the code for better maintainability. PR [#68](https://github.com/fujidana/vscode-spec-data/pull/68), [#69](https://github.com/fujidana/vscode-spec-data/pull/69), [#76](https://github.com/fujidana/vscode-spec-data/pull/76).
- Change the scope of `spec-data.preview.plot.enableMultipleSelection` and `spec-data.preview.plot.enableRightAxis` settings to language-overridable. PR [#71](https://github.com/fujidana/vscode-spec-data/pull/71).

### Fixed

- Fix an issue where preview panels do not dispose event handlers when being closed. This could cause memory leaks. PR [#70](https://github.com/fujidana/vscode-spec-data/pull/70).
- Fix an issue where the preview was not properly re-initialized when switching language modes of the text editor while the preview panel was open. PR [#73](https://github.com/fujidana/vscode-spec-data/pull/73), [#78](https://github.com/fujidana/vscode-spec-data/pull/78).
- Fix an issue where commands and editor actions are mistakenly executed on another window than the active one. PR [#74](https://github.com/fujidana/vscode-spec-data/pull/74).
- Fix another minor issue related to the preview panel. PR [#77](https://github.com/fujidana/vscode-spec-data/pull/77).

## [2.6.1] -- 2026-11-18

### Changed

- Raise the minimum VS Code version to 1.140.0.
- Bump `plotly.js-cartesian-dist-min` dependency to 4.3.0.

## [2.6.0] -- 2026-10-13

### Added

- Support graph exports in JSON format. Issue [#59](https://github.com/fujidana/vscode-spec-data/issues/59).
- Enable graph preview feature for files whose language ID is `csv` or `tsv` (language IDs defined by other extensions). Issue [#62](https://github.com/fujidana/vscode-spec-data/issues/62).

### Changed

- Reflect source filename in the default filename for exporting graphs. Issue [#57](https://github.com/fujidana/vscode-spec-data/issues/57).
- Change the webview panel ID from `spec-data.preview` to `spec-data.preview.panel`.
- Bump `plotly.js-cartesian-dist-min` dependency to 4.1.2.
  - Plotly.js changed the behavior to parse color inputs. Extension users who has customized the graph appearance using the settings may be affected by this change. See Plotly.js's documents, [Specifying Colors in JavaScript](https://plotly.com/javascript/colors/) and [Migrating to Plotly.js v4 in JavaScript](https://plotly.com/javascript/guides/migrating-to-v4/#removed-color-inputs), for details.
  - Hide "Share Chart" button by default shown in the modebar because it is unavailable in VS Code's webview sandbox. Issue [#54](https://github.com/fujidana/vscode-spec-data/issues/54).

## [2.5.0] -- 2026-08-02

### Added

- Make a format for exporting graphs selectable via `spec-data.preview.plot.exportFormat` setting. The default is `png`. Issue [#52](https://github.com/fujidana/vscode-spec-data/issues/52).

### Changed

- Raise the minimum VS Code version to 1.125.0.
- Bump `plotly.js-cartesian-dist-min` dependency to 3.7.0.

## [2.4.1] -- 2026-06-17

### Changed

- Select proper axes of newly created graphs when the source is _fixed width text format_ __spec__ outputs. Issue [#48](https://github.com/fujidana/vscode-spec-data/issues/48).

## [2.4.0] -- 2026-06-15

### Added

- Support _fixed width text format_ (continuous whitespaces as a delimiter and padding) in `csv-row` and `csv-column` language IDs. The extension automatically determines whether the file content of these languages IDs is either the _fixed width text format_ or _delimiter-separated values format_ (a single whitespace, tab, or comma as a delimiter). Issue [#45](https://github.com/fujidana/vscode-spec-data/issues/45).

### Changed

- Bump `plotly.js-cartesian-dist-min` dependency to 3.6.0.

## [2.3.0] -- 2026-05-15

### Added

- Equip Custom Editor (editor ID: `spec-data.preview.editor`). The preview can be shown in a Custom Editor in addition to a regular Webview panel. Issue [#42](https://github.com/fujidana/vscode-spec-data/issues/42).
  - Add Several commands and corresponding menubar items for the Custom Editor.
  - Reassign Ctrl+Shift+V (macOS: Cmd+Shift+V) keyboard shortcut from "Open Preview", which shows a regular WebView Panel, to "Reopen as Preview/Text", which toggles the Custom Editor.

### Changed

- Rename several command IDs. This affects users who have customized keyboard shortcuts for these commands.
- Rename the `spec-data.preview.table.columnsPerLine` setting key to `spec-data.preview.table.columnsPerRow`.
- Raise the minimum VS Code version to 1.120.0.
- Remove dependency on `minimatch`.

## [2.2.0] -- 2026-03-31

### Added

- Enable to draw heatmaps and contour plots. `spec-data` scan data using multiple motors (`mesh` and `fscan`) and a matrix data in CSV file can be displayed as these plot types. Issue [#35](https://github.com/fujidana/vscode-spec-data/issues/35).
- Add `spec-data.preview.plot.colorScale` setting to control the color scale for these plot types.

### Changed

- Redesign the settings to control the graph appearance. Issue [#37](https://github.com/fujidana/vscode-spec-data/issues/37).
  - Add `spec-data.preview.plot.template.data` and `spec-data.preview.plot.template.layout` settings.
  - Deprecate `spec-data.preview.traceTemplate` and `spec-data.preview.layoutTemplate` settings.
  - Delete previously deprecated `spec-data.preview.plot.templates` setting.
- Change the Plotly.js bundle from `plotly.js-basic-dist-min` to `plotly.js-cartesian-dist-min` to support heatmaps and contour plots.
- Bump `minimatch` dependency to 9.0.4.

### Fix

- Fix a problem where in some situations language-overridable settings were not reflected.

## [2.1.0] -- 2026-03-17

### Added

- Use _Problems_ view to report finer information about parsing errors and warnings. Issue [#33](https://github.com/fujidana/vscode-spec-data/issues/33).
- Restruct the code for multilingual support (i.e, internationalization) and add Japanese localization. Issue [#31](https://github.com/fujidana/vscode-spec-data/issues/31).
- Set the icon of preview tabs to `graph-line` codicon. Issue [#29](https://github.com/fujidana/vscode-spec-data/issues/29).

### Changed

- Bump `plotly.js-basic-dist-min` dependency to 3.4.0 and `minimatch` dependency to 10.2.4.
- Raise the minimum VS Code version to 1.110.0.

## [2.0.1] -- 2025-09-04

### Changed

- Bump `plotly.js-basic-dist-min` dependency to 3.1.0.
- Raise the minimum VS Code version to 1.102.0.

### Fix

- Fix an issue where unlocked preview is not updated when the selected file is changed. Issue [#23](https://github.com/fujidana/vscode-spec-data/issues/23).

## [2.0.0] -- 2025-08-07

### Added

- Enable to automatically lock a editor group when a preview panel is created. The feature can be enabled at newly added `spec-data.preview.autoLockGroup` setting. Issue [#14](https://github.com/fujidana/vscode-spec-data/issues/14).

### Changed

- Restructure the parser code for better performance. Issue [#21](https://github.com/fujidana/vscode-spec-data/issues/21), PR [#15](https://github.com/fujidana/vscode-spec-data/pull/15), [#18](https://github.com/fujidana/vscode-spec-data/pull/18).
- The scopes of several configuration points are changed. Issue [#17](https://github.com/fujidana/vscode-spec-data/issues/17).
- Deprecate `spec-data.preview.applyContentSecurityPolicy` setting. The content security policy (CSP) are now always applied to web contents.
- Bump `plotly.js-basic-dist-min` dependency to 3.0.3 and `minimatch` dependency to 10.0.3.

### Fix

- Fix an issue where the scroll position of a preview was not correctly restored when reloaded. Issue [#19](https://github.com/fujidana/vscode-spec-data/issues/19).

## [1.7.4] -- 2025-06-05

### Changed

- Migrate the bundler from `webpack` to `esbuild`.
- Bump `plotly.js-basic-dist-min` dependency to 3.0.1.
- Raise the minimum VS Code version to 1.100.0.
- Use newly added `vscode.workspace.decode()` function instead of `util.TextDecoder` to decode file contents, which will dissolve a rare problem that may occur when a user sets a minor encoding in `files.encoding` settings. See [fujidana/vscode-spec-command#6](https://github.com/fujidana/vscode-spec-command/issues/6).

### Fixed

- Fix an issue where the visibility of graphs in a preview was not retained when the pane was hidden and shown again. issue [#12](https://github.com/fujidana/vscode-spec-data/issues/12)

## [1.7.3] -- 2025-02-17

### Changed

- Bump `plotly.js-basic-dist-min` dependency to 3.0.0.
- Raise the minimum VS Code version to 1.97.0.

## [1.7.2] -- 2024-11-06

### Fixed

- Fixed an issue where checkboxes that control log/linear scaling for right-axis function incorrectly.

## [1.7.1] -- 2024-11-01

### Changed

- Bump `plotly.js-basic-dist-min` dependency to 2.35.2.
- Raise the minimum VS Code version to 1.95.0.
- Cease marking up numeric values in a CSV file for syntax highlighting. When a file contains thousands of colorized elements per line, response of the editor such as scrolling becomes laggy (and the extension author often handles such files).

## [1.7.0] -- 2024-09-03

### Added

- Enable to draw a graph using the right axis (_y2_), in addition to the normal left axis (_y_).
  - Add `spec-data.preview.plot.enableRightAxis` setting, which determines the UIs for right-axis selection hidden or not.
  - Add "spec-data: Toggle Right Axis" in the command pallete, which is selectable when the preview panel is active. Use this for ad-hoc switch from the original left-axis-only behavior.
- Add preview-to-editor scroll synchronization feature, which is currently enabled by default. Issue [#2](https://github.com/fujidana/vscode-spec-data/issues/2).
  - Add `spec-data.preview.scrollEditorWithPreview` setting, which enables or disables this feature.
- Make the scroll behavior of preview pane selectable, smooth or instant.
  - Add `spec-data.preview.smoothScrolling` setting to control this feature.

### Changed

- Apply many modifications on "Multiple Selection" feature.
  - Improve the behavior of "spec-command: Toggle Multiple Selection" command. Now the command updates the preview contents without reloading. As a result, the switch becomes faster and does not break the scroll position.
  - Rename `spec-data.preview.plot.experimental.enableMultipleSelection` to `spec-data.preview.plot.enableMultipleSelection` setting.
  - Apply other minor modifications.
- Keep the scroll position of a preview when it is shown again after hidden behind other tabs. issue [#7](https://github.com/fujidana/vscode-spec-data/issues/7)
- Redesign the mechanism for a user to specify Plotly.js templates for easier customization of graph appearance.
  - Deprecate `spec-data.preview.plot.templates` setting.
  - Instead introduce `spec-data.preview.plot.traceTemplate` and `spec-data.preview.plot.layoutTemplate` settings. Now the customization for traces and layout are separately specified.
  - When a user provides a template for a color theme, the extension's template for the corresponding color theme is overwritten. Previously it was merged (but then it was difficult to revert to Plotly.js's native behavior).
- Change the default (i.e., extension's) Plotly.js templates so that multiple traces are depicted in different colors.
- Make the following configuration setting available from _Folder Settings_ in a multi-root workspace:
  - `spec-data.preview.scrollPreviewWithEditor`

## [1.6.0] -- 2024-08-27

### Added

- Enable to select multiple data arrays in a graph. This feature is experimental and currently disabled by default.
  - Add `spec-data.preview.plot.experimental.enableMultipleSelection` setting, which determines the selection mode of new preview panes.
  - Add "spec-data: Toggle Multiple Selection" in the command pallete, which is selectable when the preview panel is active. Use this for ad-hoc switch from the original single-plot behavior.
- Add _first-line_ matching patterns for file associations with: `csv-row` and `csv-column`; a text file starting with `# mode: csv-row` and `# mode: csv-column` are now automatically associated with these languages.

### Changed

- Bump `plotly.js-basic-dist-min` dependency to 2.34.0 and `minimatch` dependency to 10.0.1.
- Raise the minimum VS Code version to 1.91.0.
- Rename several scope names used in syntax highlighting, based on reference: [Sublime Text / Scope Naming](https://www.sublimetext.com/docs/scope_naming.html).

## [1.5.5] -- 2023-12-30

### Changed

- Bump `plotly.js-basic-dist-min` dependency to 2.27.1.
- Raise the minimum VS Code version to 1.85.0.

## [1.5.4] -- 2023-08-20

### Changed

- Let VS Code know first line patterns for `spec-data` and `chiplot`. VS Code judges the file association by the first line if its file extension is unknown.
- Bump `plotly.js-basic-dist-min` dependency to 2.25.2 and `minimatch` dependency to 9.0.3.
- Raise the minimum VS Code version to 1.78.0.

## [1.5.3] -- 2023-05-22

### Fixed

- the extension not loaded automatically when an associated file is opened

## [1.5.2] -- 2023-03-18

### Changed

- Bump `plotly.js-basic-dist-min` dependency to 2.20.0 and `minimatch` dependency to 5.1.6.
- Raise the minimum VS Code version to 1.76.0.
- Change syntax highlighting rules for CSV files slightly (optimize the rules for files that mostly contain numeric values).

## [1.5.1] -- 2022-12-28

### Changed

- Bump `plotly.js-basic-dist-min` dependency to 2.17.0 and `minimatch` dependency to 5.1.2.
- Raise the minimum VS Code version to 1.74.0.

### Fixed

- minor syntax highlighting problem in CSV files

## [1.5.0] -- 2022-11-23

### Added

- support for general CSV format consisting of numeric values only. The delmiter can be either a whitespace, tab, or comma and is auto-detected. To allow a user to select in which diretion (row-wise or column-wise) an array is extracted from a table for a graph, two language IDs, `csv-row` and `csv-column`, are provided. The following features are supported:
  - preview feature
  - syntax highlighting feature
- support for DppMCA spectra data file format (language ID: `dppmca`, file extension: `.mca`). DppMCA is a DP5 Digital Pulse Prosessor Display & Acquisition Software for Multichannel Analyzers, developed by Amptek. The following features are supported:
  - preview feature
  - syntax highlighting feature
  - code navigation feature
  - code folding feature

### Changed

- Remove `spec-mca` language ID and migrate the support for ESRF's spec MCA format into `csv-row`.
- Assign `.mca` file extension for `dppmca` (previously for `spec-mca`).
- Bump `plotly.js-basic-dist-min` dependency to 2.16.3.

## [1.4.5] -- 2022-10-12

### Fixed

- graphs not being drawn at all because Plotly.js was not bundled (a bug introduced in v1.4.3)

### Changed

- Bump `plotly.js-basic-dist-min` dependency to 2.15.1.

## [1.4.3] -- 2022-09-26

### Changed

- Migrate the package manager to `pnpm`.
- Bump `plotly.js-basic-dist-min` dependency to 2.14.0.
- Raise the minimum VS Code version to 1.71.0.

### Fixed

- failure in parsing unopened documents in workspace folders when KOI8-U (Cyrillic) is the preferred text encoding.

## [1.4.2] -- 2022-06-30

### Added

- _High Contrast Light_ color theme support

### Changed

- Bump `plotly.js-basic-dist-min` and `minimatch` dependencies to 2.12.1 and 5.1.0, respectively.
- Raise the minimum VS Code version to 1.68.0.

## [1.4.1] -- 2022-03-29

### Changed

- Bump `plotly.js-basic-dist-min` and `minimatch` dependencies to 2.11.1 and 5.0.1, respectively.
- Raise the minimum VS Code version to 1.65.0.

## [1.4.0] -- 2021-12-02

### Added

- support for MCA data format (language ID: `spec-mca`, file extension: `.mca`)
  - preview feature
  - syntax highlighting feature
- point number (i.e., array index) in the x-axis option (`spec-data` and `chiplot` only).

### Changed

- Bump `plotly.js-basic-dist-min` dependency to 2.6.4.

### Fixed

- failure in restoring a `spec-data` preview when VS Code relaunches

## [1.3.0] -- 2021-09-21

### Added

- syntax highlighting feature for chiplot

### Changed

- Make `spec-data` syntax parser a bit more lenient so that delimited text not generated by __spec__ can be plotted after minor modification.
- Improve a behavior after a parser fails to analyze the text content.
- Bump `plotly.js-basic-dist-min` dependency to 2.5.1.
- Rename the configuration key from `spec-data.preview.plot.template` to `spec-data.preview.plot.templates` and eleminate `all` key in it.
- Make the following configuration options available from _Folder Settings_ in a multi-root workspace:
  - `spec-data.preview.retainContextWhenHidden`
  - `spec-data.preview.applyContentSecurityPolicy`
  - `spec-data.preview.plot.maximumNumberOfPlots`
  - `spec-data.preview.plot.height`
  - `spec-data.preview.plot.templates`
  - `spec-data.preview.table.hide`
  - `spec-data.preview.table.columnsPerLine`
  - `spec-data.preview.table.headerType`

### Fixed

- editor-to-preview scroll synchronization not working well when multiple previews were opened for a single file
- `files.encoding` setting for `spec-data` language ID scope wrongly being referred to for a `chiplot` file
- `files.encoding` setting in _Folder Settings_ not being reffered to in a multi-root workspace

### Security

- Add `img-src blob:` in the content security policy of the webview to avoid an error when a download button is pressed (still it does not seem a file is downloaded into a local storage).
- Set the other policies more restrictive.
- Allow preview feature in untrusted workspaces on a condition that the content security policy is forcibly applied (regardless of the `spec-data.preview.applyContentSecurityPolicy` setting).

## [1.2.0] -- 2021-09-14

### Changed

- Adapt for a web extension. The extension becomes available in VS Code for the Web.
- Migrate the extension to use webpack.
- Refer to the built-in `files.encoding` setting ID for the text encoding of files not shown in editors. Previously it was fixed to `"utf-8"`.

### Fixed

- several commands (menu items in the Explorer viewlet) not responding when the extension is not activated beforehand

## [1.1.3] -- 2021-08-23

### Changed

- Add validation rules to configuration options.

### Fixed

- adaptation of several graph styles such as line color to the color theme kinds not working (a bug introduced in v1.1.0)
- keyboard shortcuts not working for either spec data or chiplot files (a bug introduced in v1.1.2)

## [1.1.2] -- 2021-08-19

### Fixed

- keyboard shortcuts not working for chiplot files

## [1.1.1] -- 2021-08-15

### Changed

- Migrate the dependency from `plotly.js-dist-min` to `plotly.js-basic-dist-min` (smaller package) and bump the version to 2.3.1.

### Fixed

- axis label being lost when the log-scale checkbox is checked

### Security

- Remove `unsafe-eval` from the `script-src` in the Content Security Policy so as to apply a stricter security rule. (Several partial bundles of Plotly.js including `basic` have been function-constructor-free, while the main Plotly.js bundle has not been yet. See GitHub Issue [plotly/plotly.js#897](https://github.com/plotly/plotly.js/issues/897), especially [issuecomment-781422217](https://github.com/plotly/plotly.js/issues/897#issuecomment-781422217), for details.)

## [1.1.0] -- 2021-07-22

### Added

- support for chiplot format (preview feature only)
- checkboxes in a preview to control y-axis scaling (linear or log) of the respective plots
- persistence of state in a preview, such as checkbox and dropdown menu selections
  - Restore the state when a preview becomes visible after being moved into the background.
    - By default the state inside graphs such as scaling is not stored. When one wants to keep this state, enable `spec-data.preview.retainContextWhenHidden` setting (but keep it in mind that this increases memory usage).
  - Restore the state when VS Code restarts.

### Changed

- Bump `plotly.js-dist-min` dependency to 2.2.1.

## [1.0.0] -- 2021-07-08

### Added

- extension icon
- checkboxes in a preview to control the visibility of the respective plots
- checkboxes in a preview to control the visibility of the respective motor-position tables
- dropdown lists at the top of respective graphs in a preview for data column selection
- adaptation of graph apperance to the color theme kinds of the window (_light_, _dark_, and _high contrast_)
- commands acceccible from file explorer and editor
  - _Open Locked Preview_
  - _Open Locked Preview to the Side_
- commands accessible from a preview
  - _Show Source_
  - _Refresh Preview_
  - _Toggle Preview Locking_
- configuration options
  - `spec-data.preview.retainContextWhenHidden`
  - `spec-data.preview.scrollPreviewWithEditor`
  - `spec-data.preview.plot.maximumNumberOfPlots`
  - `spec-data.preview.plot.height`
  - `spec-data.preview.plot.template`
  - `spec-data.preview.table.hide`
  - `spec-data.preview.table.columnsPerLine`
  - `spec-data.preview.table.headerType`
  - `spec-data.preview.applyContentSecurityPolicy`

### Changed

- language ID from `spec-scan` to `spec-data` (since the official PDF manual written by CSS calls it _standard data file format_)
- preview window handling
  - In the previous version, a new preview is created whenever requested.
  - In this version, at most a single _Live Preview_ (IOW, _Unlocked Preview_) is open and the preview is reused when the active editor opens another __spec__ data file. One can handle multiple previews by _Open Locked Preview_ and other relevant commands.
- deportation of inline scripts from preview HTML source (better coding manner known as unobtrusive JavaScript)

### Security

- Fix a data injection vulnerability, which occured when angle brackets (`<`, `>`) were included in a data file.
- Support _Workspace Trust_:
  - Preview feature is disabled in untrusted workspaces because protection against data injection has not been comprehensively surveyed.
  - The other features are allowed in untrusted workspaces.
- Apply a content security policy to a preview. This can be disabled by `spec-data.preview.applyContentSecurityPolicy` setting.

## [0.1.0] -- 2021-06-16

### Added

- syntax highlighting features
- code navigation feature
- code folding feature
- preview feature
  - showing motor positions before scan in table
  - showing scan data in graphical view, powered by [Plotly.js](https://plotly.com/javascript/) v2.0.0
- commands accessible from file explorer and editor
  - _Open Preview_
  - _Open Preview to the Side_

[Unreleased]: https://github.com/fujidana/vscode-spec-data/compare/v2.8.0...HEAD
[2.8.0]: https://github.com/fujidana/vscode-spec-data/compare/v2.7.1...v2.8.0
[2.7.1]: https://github.com/fujidana/vscode-spec-data/compare/v2.7.0...v2.7.1
[2.7.0]: https://github.com/fujidana/vscode-spec-data/compare/v2.6.1...v2.7.0
[2.6.1]: https://github.com/fujidana/vscode-spec-data/compare/v2.6.0...v2.6.1
[2.6.0]: https://github.com/fujidana/vscode-spec-data/compare/v2.5.0...v2.6.0
[2.5.0]: https://github.com/fujidana/vscode-spec-data/compare/v2.4.1...v2.5.0
[2.4.1]: https://github.com/fujidana/vscode-spec-data/compare/v2.4.0...v2.4.1
[2.4.0]: https://github.com/fujidana/vscode-spec-data/compare/v2.3.0...v2.4.0
[2.3.0]: https://github.com/fujidana/vscode-spec-data/compare/v2.2.0...v2.3.0
[2.2.0]: https://github.com/fujidana/vscode-spec-data/compare/v2.1.0...v2.2.0
[2.1.0]: https://github.com/fujidana/vscode-spec-data/compare/v2.0.1...v2.1.0
[2.0.1]: https://github.com/fujidana/vscode-spec-data/compare/v2.0.0...v2.0.1
[2.0.0]: https://github.com/fujidana/vscode-spec-data/compare/v1.7.4...v2.0.0
[1.7.4]: https://github.com/fujidana/vscode-spec-data/compare/v1.7.3...v1.7.4
[1.7.3]: https://github.com/fujidana/vscode-spec-data/compare/v1.7.2...v1.7.3
[1.7.2]: https://github.com/fujidana/vscode-spec-data/compare/v1.7.1...v1.7.2
[1.7.1]: https://github.com/fujidana/vscode-spec-data/compare/v1.7.0...v1.7.1
[1.7.0]: https://github.com/fujidana/vscode-spec-data/compare/v1.6.0...v1.7.0
[1.6.0]: https://github.com/fujidana/vscode-spec-data/compare/v1.5.5...v1.6.0
[1.5.5]: https://github.com/fujidana/vscode-spec-data/compare/v1.5.4...v1.5.5
[1.5.4]: https://github.com/fujidana/vscode-spec-data/compare/v1.5.3...v1.5.4
[1.5.3]: https://github.com/fujidana/vscode-spec-data/compare/v1.5.2...v1.5.3
[1.5.2]: https://github.com/fujidana/vscode-spec-data/compare/v1.5.1...v1.5.2
[1.5.1]: https://github.com/fujidana/vscode-spec-data/compare/v1.5.0...v1.5.1
[1.5.0]: https://github.com/fujidana/vscode-spec-data/compare/v1.4.5...v1.5.0
[1.4.5]: https://github.com/fujidana/vscode-spec-data/compare/v1.4.3...v1.4.5
[1.4.3]: https://github.com/fujidana/vscode-spec-data/compare/v1.4.2...v1.4.3
[1.4.2]: https://github.com/fujidana/vscode-spec-data/compare/v1.4.1...v1.4.2
[1.4.1]: https://github.com/fujidana/vscode-spec-data/compare/v1.4.0...v1.4.1
[1.4.0]: https://github.com/fujidana/vscode-spec-data/compare/v1.3.0...v1.4.0
[1.3.0]: https://github.com/fujidana/vscode-spec-data/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/fujidana/vscode-spec-data/compare/v1.1.3...v1.2.0
[1.1.3]: https://github.com/fujidana/vscode-spec-data/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/fujidana/vscode-spec-data/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/fujidana/vscode-spec-data/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/fujidana/vscode-spec-data/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/fujidana/vscode-spec-data/compare/v0.1.0...v1.0.0
[0.1.0]: https://github.com/fujidana/vscode-spec-data/releases/tag/v0.1.0
