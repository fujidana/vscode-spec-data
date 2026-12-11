import * as vscode from 'vscode';

export async function getFixtureFileContent(fixtureName: string): Promise<string> {
	const extension = vscode.extensions.getExtension('fujidana.spec-data')!;
	const fixtureUri = vscode.Uri.joinPath(extension.extensionUri, 'src', 'main', 'test', 'fixtures', fixtureName);
	return await vscode.workspace.decode(await vscode.workspace.fs.readFile(fixtureUri), { uri: fixtureUri });
}

export function rangeToArray(range: vscode.Range): number[] {
	return [
		range.start.line,
		range.start.character,
		range.end.line,
		range.end.character,
	];
}
