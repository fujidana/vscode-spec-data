# VS Code Extension for __spec__ Data File, CSV, and Others

<!-- markdownlint-disable line-length fenced-code-language -->

> [!NOTE]
> The extension bumped the bundled Plotly.js version from v3.x to v4.x in v2.6.0. Plotly.js changed acceptable color formats in v4.x. Extension users who have customized the graph appearance using the settings may be affected by this change. See the document titled [Migrating to Plotly.js v4 in JavaScript](https://plotly.com/javascript/guides/migrating-to-v4/#removed-color-inputs) for details.

With this extension, users can browse spreadsheet-like data as a line plot, heatmap, or contour plot in the editor panes of Visual Studio Code (VS Code).
Supported file formats are CSV, __spec__ standard data file format and some others.
See the [Supported file formats](#supported-file-formats) section for details.

The graph feature can be controlled in a similar way to VS Code's built-in Markdown preview.
For example, _Reopen as Preview/Text_ command (Win/Linux: `Ctrl+Shift+V`, Mac: `Cmd+Shift+V`) is available when a supported file is open.

![screenshot](resources/screenshot.png)

## Supported File Formats

The data file formats the exension supports are as follows:

- __CSV file__ (ID: `csv-column`, `csv-row`, `csv`, `tsv`): _character-separated values_ formats.
  - `csv-column` and `csv-row` are preferred language IDs for the extension. A pair of columns in a `csv-column` file and that of rows in a `csv-row` file is graphically plotted. Also, most language features the extension provides are applied to both formats.
  - `csv` and `tsv` (defined by other extensions) are partially supported. The extension provides the preview feature, regarding the file content as column-wise. See Issue [#62](https://github.com/fujidana/vscode-spec-data/issues/62) for the reasons why the extension does not define them directly.
  - _Fixed width text format_ (contiguous whitespaces as a delimiter and padding) and _delimiter-separated values format_ (a single whitespace, tab, or comma as a delimiter) are supported. They are automatically detected by the file content.
  - All cells must be numeric (or `NaN` or `(+|-)Infinity`); string may appear only in a header line.
  - Comments are allowed. They should start with a hash character (`#`).
  - A data file exported by ESRF's __spec__ macro, [BLISS / mca.mac](https://www.esrf.fr/blissdb/macros/macdoc.py?macname=mca.mac), is also covered in `csv-row`.
- __spec standard data file__ (ID: `spec-data`, extension: `.spec`): a text file the __spec__ software outputs during various scan commands.
  - Note that the __spec__ software does not specify a file extension for the data format. Use of `.spec` for __spec__ data file is a preference of the extension author.
- __fit2d chiplot file format__ (ID: `chiplot`, extension: `.chi`): a text file format in which __fit2d__ software imports and exports one-dimensional dataset such as scattering profiles.
- __DppMCA spectra data file format__ (ID: `dppmca`, extension: `.mca`): a text file exported by Amptek's DppMCA.exe (DP5 Digital Pulse Prosessor Display & Acquisition Software for Multichannel Analyzers).

While the default file associations (relations between language identifier and file extensions) are set as listed above, a user can customize them using `files.associations` setting.
Read [Language Support in Visual Studio Code](https://code.visualstudio.com/docs/languages/overview) (official document of VS Code) for further details.

The _Custom Editor_ feature the extension provides for previewing the files is currently configured as _optional_.
This means that VS Code opens a file supported by the extension with VS Code's built-in text editor and a user needs to switch the editor by calling the _Reopen With Editor_ command (or selecting the equivalent button/menu item) to preview data graphically.
A user can change the precedence of the editors via `workbench.editorAssociations` setting.

The following example settings let VS Code open files whose filename end with `_mca.dat` and `.spec` with the extension's preview editor. Note that `*.spec` is by default associated with `spec-data` and thus setting it in `files.associations` is unnecessary.

```json
// settings.json
{
    "files.associations": {
        "*_mca.dat": "csv-column",
    },
    "workbench.editorAssociations": {
        "*_mca.dat": "spec-data.preview.editor",
        "*.spec": "spec-data.preview.editor"
    }
}
```

## What's __spec__?

> __spec__ is internationally recognized as the leading software for instrument control and data acquisition in X-ray diffraction experiments.
> It is used at more than 200 synchrotrons, industrial laboratories, universities and research facilities around the globe.

_cited from [CSS - Certified Scientific Software](https://www.certif.com) homepage._

Note that the extension is not the official one developed by Certified Scientific Software.
Use [GitHub Issues](https://github.com/fujidana/vscode-spec-data/issues) for bug reports and feature requests about the extension.

## Features

- __Syntax highlighting__
- __Diagnostics__: show parsing errors and warnings in the _Problems_ view.
- __Code navigation__ (`spec-data` and `dppmca` only)
  - __Listing symbols in the active editor__: the list shown in the _outline_ view in the _Explorer_ view and breadcrumbs at the top of the editor view
- __Code folding__ (`spec-data` and `dppmca` only)
- __Preview__
  - motor positions just before a scan in a table view (`spec-data` only)
  - data shown in a line plot, heatmap, or contour plot. This feature is powered by [Plotly.js](https://plotly.com/javascript/).
  - scroll sync between an editor and a preview
  - Preview can be shown both in a __Webview Panel__ (panel ID: `spec-data.preview.panel`) and in a __Custom Editor__ (editor ID: `spec-data.preview.editor`).

## Requirements

Nothing.

## Extension Settings

This extension contributes configuration options, accecible from the _Settings_ editor (Win/Linux: `Ctrl+,`, Mac: `Cmd+,`).
Read [Visual Studio Code User and Workspace Settings](https://code.visualstudio.com/docs/getstarted/settings) for details about the _Settings_ window.

### File Associations

See the [Supported File Formats](#supported-file-formats) section for details.

### Customization of Graph Appearances

The extension adapts graph appearance to the active VS Code color theme.
You can customize it with the following settings:

- `spec-data.preview.plot.template.data`: controls data appearance, such as line colors.
- `spec-data.preview.plot.template.layout`: controls layout appearance, such as background colors.

Each setting accepts a JSON object keyed by color theme (`light`, `dark`, `highContrast`, or `highContrastLight`).
The value for the active theme is applied to the graph.

For each theme, the `data` setting takes a _data template_ and the `layout` setting takes a _layout template_.
These correspond to the `data` and `layout` properties of a Plotly.js `Template` object.
In a _data template_, each plot type (`scatter`, `heatmap`, or `contour`) maps to an array of style objects.
Their settings are applied cyclically when a graph contains multiple traces.
A _layout template_ contains properties that control the graph layout directly.

The built-in templates are defined in [src/main/template-data.json](src/main/template-data.json) and [src/main/template-layout.json](src/main/template-layout.json).
These files have the same structure as the corresponding setting values and can serve as examples.
For available properties, see the Plotly.js references for [scatter traces](https://plotly.com/javascript/reference/scatter), [heatmap traces](https://plotly.com/javascript/reference/heatmap), [contour traces](https://plotly.com/javascript/reference/contour), and [layout](https://plotly.com/javascript/reference/layout).

Dot notation such as `"marker.color"` is not supported as a key.
Use nested objects instead.

Colors can use the formats described in the CSS Color 4 specification.
See Plotly.js's [color documentation](https://plotly.com/javascript/colors/) and [v4 migration guide](https://plotly.com/javascript/guides/migrating-to-v4/#removed-color-inputs) for details.

Since v2.2.0, templates are shallow-merged for each color theme, with user-defined values taking precedence.
A user-defined value replaces the built-in value with the same top-level key; built-in values for keys not specified by the user are preserved.
Set a value to `null` or an array to `[]` to override the corresponding built-in value and restore Plotly.js's default appearance for that property.
For example, the following settings replace the built-in `scatter` data template with an empty array and reset `plot_bgcolor` for the `highContrast` theme.
Other built-in data and layout properties for that theme, as well as the built-in templates for other themes, remain unchanged.

```json
// settings.json
{
    "spec-data.preview.plot.template.data": {
        "highContrast": {
            "scatter": []
        }
    },
    "spec-data.preview.plot.template.layout": {
        "highContrast": {
            "plot_bgcolor": null
        }
    }
}
```

## Known Issues

See [GitHub Issues](https://github.com/fujidana/vscode-spec-data/issues) for a list of known issues.

## Release Notes

See [CHANGELOG.md](CHANGELOG.md).

## Acknowledgements

This extension bundles [Plotly.js](https://plotly.com/javascript/) (MIT License) for rendering, while relying on several open-source packages during development. Special thanks to the authors and maintainers of these projects!

## Contributing

The extension is open to contributions. Create an issue in [GitHub Issues](https://github.com/fujidana/vscode-spec-data/issues) for a bug report or a feature request.
If you want to contribute code, please read [CONTRIBUTING.md](CONTRIBUTING.md).

## Tips

### File associations using the file contents

In addition to a file extension, VS Code refers to the first line of a file to determine the file association.
A text file starting with `# mode: csv-row` and `# mode: csv-column` is automatically associated with `csv-row` and `csv-column`, respectively.

### Make __spec__ output a row-wise CSV file

The following code is an example to output the data of an MCA device in __spec__.
This assumes an MCA device that has 1024 data points of 32-bit unsigned integer (`ulong`) type is configured at #0 slot in __spec__.

```
# create a buffer
ulong array buffer[1024]

# copy MCA data to the buffer
mca_sget(0, buffer)

# output data in a row.
array_op("row_wise", buffer, 1)
array_dump("output.csv", buffer)
```

Each time `array_dump()` is executed, a new line consisting of 1024 integers is appended at the end of file.

### Make __spec__ automatically set the file extension

_SPECD/standard.mac_ defines `user_filecheck(s)` funciton, which by default simply returns the input argument `s`.
A User can override this function in order to insert a macro to massage or test the file name for `newfile`.

To make `newfile` standard macro add `".spec"` as the file extension, define the following function in __spec__.

```
def user_filecheck(s) '{
    if (s == "null" || s == "/dev/null") {
        return s
    } else if (match(s, "^(.+/)?([^./]+)\$")) {
        # add ".spec" to filename if a user does not specify the file extension
        return sprintf("%s.spec", s)
    } else {
        # simply return the provided filename if a user specifies the file extension
        return s
    }
}'
```
