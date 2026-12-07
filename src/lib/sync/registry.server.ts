import type { SourceConnector } from './types';
import { notionConnector } from '../notion-connector.server';
import { driveConnector } from '../drive-connector.server';

// Add a new source by writing its connector and listing it here. Nothing else changes.
const connectors: SourceConnector[] = [notionConnector, driveConnector];

export const registeredConnectors: readonly SourceConnector[] = connectors;
export const registeredSources = connectors.map(c => c.source);
export function connectorFor(source: string) { return connectors.find(c => c.source === source) ?? null; }
