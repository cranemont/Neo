// renderer.ts - Handles UI interactions in the Electron renderer process

// DOM Elements

import type { ExecutionResult } from 'explorer';

const scenarioInput = document.getElementById('scenario');
const baseUrlInput = document.getElementById('baseUrl');
const apiKeyInput = document.getElementById('apiKey');
const inputsContainer = document.getElementById('inputs-container');
const addInputButton = document.getElementById('add-input');
const domainContextContainer = document.getElementById('domain-context-container');
const addDomainContextButton = document.getElementById('add-domain-context');
const runTestButton = document.getElementById('run-test');
const clearCacheButton = document.getElementById('clear-cache');
const resultsContainer = document.getElementById('results-container');
const resultStatus = document.getElementById('result-status');
const resultDescription = document.getElementById('result-description');
const playwrightCode = document.getElementById('playwright-code');
const playwrightAssertion = document.getElementById('playwright-assertion');

// Add a new user input row
function addInputRow(key = '', value = '', description = '') {
  const inputRow = document.createElement('div');
  inputRow.className = 'input-row';

  const keyInput = document.createElement('input');
  keyInput.type = 'text';
  keyInput.placeholder = 'Key';
  keyInput.value = key;

  const valueInput = document.createElement('input');
  valueInput.type = 'text';
  valueInput.placeholder = 'Value';
  valueInput.value = value;

  const descriptionInput = document.createElement('input');
  descriptionInput.type = 'text';
  descriptionInput.placeholder = 'Description';
  descriptionInput.value = description;

  const removeButton = document.createElement('button');
  removeButton.textContent = 'Remove';
  removeButton.addEventListener('click', () => {
    inputRow.remove();
  });

  inputRow.appendChild(keyInput);
  inputRow.appendChild(valueInput);
  inputRow.appendChild(descriptionInput);
  inputRow.appendChild(removeButton);

  inputsContainer.appendChild(inputRow);
}

// Get all user inputs from the form
function getUserInputs() {
  const inputs = [];
  const inputRows = inputsContainer.querySelectorAll('.input-row');

  for (const row of inputRows) {
    const keyInput = row.querySelector('input:nth-child(1)');
    const valueInput = row.querySelector('input:nth-child(2)');
    const descriptionInput = row.querySelector('input:nth-child(3)');

    if (keyInput.value && valueInput.value) {
      inputs.push({
        key: keyInput.value,
        value: valueInput.value,
        description: descriptionInput.value || '',
      });
    }
  }

  return inputs;
}

// Add a new domain context row
function addDomainContextRow(value = '') {
  const contextRow = document.createElement('div');
  contextRow.className = 'context-row';

  const valueInput = document.createElement('input');
  valueInput.type = 'text';
  valueInput.placeholder = 'Value';
  valueInput.value = value;

  const removeButton = document.createElement('button');
  removeButton.textContent = 'Remove';
  removeButton.addEventListener('click', () => {
    contextRow.remove();
  });

  contextRow.appendChild(valueInput);
  contextRow.appendChild(removeButton);

  domainContextContainer.appendChild(contextRow);
}

// Get all domain context from the form
function getDomainContext() {
  const context: string[] = [];
  const contextRows = domainContextContainer.querySelectorAll('.context-row');

  for (const row of contextRows) {
    context.push(row.querySelector('input')?.value ?? '');
  }

  return context;
}

// Display test results
function displayResults(result: ExecutionResult) {
  resultsContainer.style.display = 'block';

  // Display status
  const heading = document.createElement('h3');
  heading.className = result.status.toLowerCase();
  heading.textContent = result.status;
  resultStatus.replaceChildren(heading);

  // Display description
  resultDescription.textContent = result.description;

  // Display Playwright code
  playwrightCode.textContent = result.playwrightCodes.join('\n\n');

  // Display assertion if available
  if (result.playwrightAssertion) {
    playwrightAssertion.textContent = result.playwrightAssertion;
  } else {
    playwrightAssertion.textContent = 'No assertion provided';
  }
}

// Event Listeners
document.addEventListener('DOMContentLoaded', () => {
  // Add initial input row
  addInputRow();

  // Add initial domain context row
  addDomainContextRow();

  // Add input button
  addInputButton.addEventListener('click', () => {
    addInputRow();
  });

  // Add domain context button
  addDomainContextButton.addEventListener('click', () => {
    addDomainContextRow();
  });

  // Run test button
  runTestButton.addEventListener('click', async () => {
    const testData = {
      scenario: scenarioInput.value,
      baseUrl: baseUrlInput.value,
      userInputs: getUserInputs(),
      apiKey: apiKeyInput.value,
      domainContext: getDomainContext(),
    };

    try {
      runTestButton.disabled = true;
      runTestButton.textContent = 'Running...';

      const result: ExecutionResult = await window.apiserver.runTest(testData);
      displayResults(result);
    } catch (error) {
      console.error('Error running test:', error);
      alert('Error running test. Check the console for details.');
    } finally {
      runTestButton.disabled = false;
      runTestButton.textContent = 'Run Test';
    }
  });

  // Clear cache button
  clearCacheButton.addEventListener('click', async () => {
    try {
      clearCacheButton.disabled = true;
      clearCacheButton.textContent = 'Clearing...';
      await window.apiserver.clearBrowserCache();
      alert('Browser cache cleared successfully!');
    } catch (error) {
      console.error('Error clearing browser cache:', error);
      alert('Error clearing browser cache. Check the console for details.');
    } finally {
      clearCacheButton.disabled = false;
      clearCacheButton.textContent = 'Clear Browser Cache';
    }
  });
});
