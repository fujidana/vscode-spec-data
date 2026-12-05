import * as vscode from 'vscode';
import { Controller } from './controller';

export function activate(context: vscode.ExtensionContext): void {
	new Controller(context);
}

export function deactivate(): void {
}
