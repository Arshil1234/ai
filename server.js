const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const GROQ_API_KEY = process.env.GROQ_API_KEY;
const HTML_PATH = path.join(__dirname, 'random.html');

// Read the HTML file from disk
async function loadHtml() {
  return fs.promises.readFile(HTML_PATH, 'utf8');
}

// Send HTML back to the browser with the result filled in
function sendHtml(res, html, statusCode = 200) {
  res.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

// Show an error message in the result area
async function sendError(res, message, statusCode = 200) {
  try {
    const html = await loadHtml();
    const updatedHtml = html.replace('The Result will be shown here.', escapeHtml(message));
    sendHtml(res, updatedHtml, statusCode);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Could not read HTML file.');
  }
}

// Prevent HTML injection in the displayed result
function escapeHtml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Read the full POST body from the request
function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';

    req.on('data', (chunk) => {
      body += chunk.toString();
    });

    req.on('end', () => resolve(body));
    req.on('error', reject);
  });
}

// Parse form data and get the prompt value
function getPromptFromBody(body) {
  const params = new URLSearchParams(body);
  return params.get('prompt') || '';
}

// Call Groq AI and return the generated text
async function getAiResponse(prompt) {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${GROQ_API_KEY}`,
    },
    body: JSON.stringify({
      model: 'llama-3.3-70b-versatile',
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!response.ok) {
    throw new Error(`API request failed with status ${response.status}`);
  }

  const data = await response.json();
  const text = data?.choices?.[0]?.message?.content;

  if (!text) {
    throw new Error('Invalid API response: no generated text found');
  }

  return text;
}

// Handle POST /ai
async function handleAiRequest(req, res) {
  try {
    const body = await readBody(req);
    const prompt = getPromptFromBody(body).trim();

    if (!prompt) {
      await sendError(res, 'Error: Please enter a prompt before submitting.');
      return;
    }

    if (!GROQ_API_KEY) {
      await sendError(res, 'Error: GROQ_API_KEY is not set on the server.');
      return;
    }

    const aiText = await getAiResponse(prompt);
    const html = await loadHtml();
    const updatedHtml = html.replace('The Result will be shown here.', escapeHtml(aiText));
    sendHtml(res, updatedHtml);
  } catch (err) {
    console.error('AI request error:', err.message);
    await sendError(res, `Error: ${err.message}`);
  }
}

// Create the server
const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];

  if (req.method === 'GET' && (url === '/' || url === '/random.html')) {
    try {
      const html = await loadHtml();
      sendHtml(res, html);
    } catch (err) {
      console.error('File read error:', err.message);
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Error: Could not read HTML file.');
    }
    return;
  }

  if (req.method === 'POST' && url === '/ai') {
    await handleAiRequest(req, res);
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('404 Not Found');
});

server.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
