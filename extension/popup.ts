import { decodeEnvelope } from './payload';
import {
  compressText,
  decompressPayload,
} from '../src/lib/zlibUtils';
import { mapPayload } from './mapping';

const TABLE_LOGICAL_NAME = 'smvs_pubconrequest';
const COLUMN_LOGICAL_NAME = 'smvs_requestpayload';

interface XrmLike {
  Page?: {
    data?: {
      entity?: {
        getEntityName?: () => string;
      };
    };
    getAttribute?: (name: string) => { getValue: () => unknown } | null;
  };
}

type FieldReadResult = { value: string } | { error: string };

function readConfiguredField(
  tableLogicalName: string,
  columnLogicalName: string
): FieldReadResult {
  const xrm = (window as Window & { Xrm?: XrmLike }).Xrm;
  const page = xrm?.Page;
  const entity = page?.data?.entity;
  if (!page || !entity?.getEntityName || !page.getAttribute) {
    return { error: 'Could not access the model-driven app form. Open a record form and try again.' };
  }

  const tableName = entity.getEntityName();
  if (tableName.toLowerCase() !== tableLogicalName.toLowerCase()) {
    return { error: `This form is "${tableName}", not the configured table "${tableLogicalName}".` };
  }

  const field = page.getAttribute(columnLogicalName);
  if (!field) {
    return { error: `Column "${columnLogicalName}" is not present on this form.` };
  }

  const value = field.getValue();
  if (typeof value !== 'string' || !value.trim()) {
    return { error: `Column "${columnLogicalName}" is empty or is not a text column.` };
  }

  return { value };
}

const status = document.querySelector<HTMLParagraphElement>('#status');
const payload = document.querySelector<HTMLPreElement>('#payload');
const copyButton = document.querySelector<HTMLButtonElement>('#copy');
const jsonViewButton = document.querySelector<HTMLButtonElement>('#json-view');
const mappedViewButton = document.querySelector<HTMLButtonElement>('#mapped-view-button');
const manualInput = document.querySelector<HTMLTextAreaElement>('#manual-input');
const compressTextButton = document.querySelector<HTMLButtonElement>('#compress-text');
const decompressTextButton = document.querySelector<HTMLButtonElement>('#decompress-text');
let manualInputUsed = false;
let outputValue: unknown;
let currentView: 'json' | 'mapped' = 'json';

function renderPayload(): void {
  if (!payload) return;
  const mapped = mapPayload(outputValue);
  const canMap = mapped !== null;
  if (!canMap) currentView = 'json';
  const showMapped = currentView === 'mapped' && canMap;
  const displayValue = showMapped ? mapped : outputValue;
  payload.textContent =
    typeof displayValue === 'string'
      ? displayValue
      : JSON.stringify(displayValue, null, 2) ?? '';
  if (copyButton) copyButton.disabled = payload.textContent.length === 0;
  if (mappedViewButton) mappedViewButton.disabled = !canMap;
  jsonViewButton?.setAttribute('aria-pressed', String(currentView === 'json'));
  mappedViewButton?.setAttribute('aria-pressed', String(showMapped));
}

function setPayload(value: unknown): void {
  outputValue = value;
  renderPayload();
}

function setStatus(message: string, isError = false): void {
  if (!status) return;
  status.textContent = message;
  status.dataset.error = String(isError);
}

jsonViewButton?.addEventListener('click', () => {
  currentView = 'json';
  renderPayload();
});
mappedViewButton?.addEventListener('click', () => {
  if (!mapPayload(outputValue)) return;
  currentView = 'mapped';
  renderPayload();
});

copyButton?.addEventListener('click', async () => {
  if (!payload?.textContent) return;
  try {
    await navigator.clipboard.writeText(payload.textContent);
    setStatus('Copied output to clipboard');
  } catch (error) {
    setStatus(error instanceof Error ? `Copy failed: ${error.message}` : 'Copy failed.', true);
  }
});

manualInput?.addEventListener('input', () => {
  manualInputUsed = true;
  const hasInput = Boolean(manualInput.value.trim());
  if (compressTextButton) compressTextButton.disabled = !hasInput;
  if (decompressTextButton) decompressTextButton.disabled = !hasInput;
  if (hasInput) setStatus('Ready to compress or decompress the entered text.');
});

async function convertText(action: 'compress' | 'decompress'): Promise<void> {
  const text = manualInput?.value ?? '';
  if (!text.trim()) {
    setStatus('Enter text before choosing an action.', true);
    return;
  }

  manualInputUsed = true;
  setPayload('');
  try {
    if (action === 'compress') {
      const compressed = compressText(text, 'zlib', 6);
      setPayload(compressed.base64);
      setStatus('Compressed text to zlib Base64.');
      return;
    }

    const decompressed = decompressPayload(text, 'base64', 'auto');
    let output = decompressed.text;
    try {
      output = JSON.stringify(JSON.parse(output), null, 2);
    } catch {
      // Keep plain text output unchanged.
    }
    setPayload(output);
    setStatus(`Decompressed text (${decompressed.detectedFormat}).`);
  } catch (error) {
    setStatus(error instanceof Error ? error.message : 'Unable to process this text.', true);
  }
}

compressTextButton?.addEventListener('click', () => void convertText('compress'));
decompressTextButton?.addEventListener('click', () => void convertText('decompress'));

async function showPayload(): Promise<void> {
  if (!status || !payload) return;

  try {
    if (
      TABLE_LOGICAL_NAME.startsWith('REPLACE_') ||
      COLUMN_LOGICAL_NAME.startsWith('REPLACE_')
    ) {
      throw new Error('Set TABLE_LOGICAL_NAME and COLUMN_LOGICAL_NAME in extension/popup.ts first.');
    }

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id === undefined) {
      throw new Error('Could not find the active browser tab.');
    }

    const [execution] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      world: 'MAIN',
      func: readConfiguredField,
      args: [TABLE_LOGICAL_NAME, COLUMN_LOGICAL_NAME],
    });

    if (manualInputUsed) return;
    const result = execution?.result;
    if (!result || 'error' in result) {
      throw new Error(result?.error ?? 'Could not read the configured form field.');
    }

    const decoded = decodeEnvelope(result.value);
    setPayload(decoded.envelope);
    setStatus(decoded.wasCompressed ? 'Payload decompressed' : 'Payload already uncompressed');
  } catch (error) {
    if (manualInputUsed) return;
    setPayload('');
    setStatus(error instanceof Error ? error.message : 'Unable to decompress this payload.', true);
  }
}

void showPayload();
