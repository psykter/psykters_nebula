// Eko7 Chat — shared across all pages. Self-contained: needs css/site.css (injected by js/navbar.js).
// Messages are built with textContent, never innerHTML, so nothing typed or fetched can inject markup.

function eko7Box() { return document.getElementById('eko7-messages'); }

function eko7Add(kind, text, opts) {
  var box = eko7Box();
  if (!box) return null;
  var el = document.createElement('div');
  el.className = 'eko-msg ' + (kind === 'user' ? 'eko-user' : 'eko-bot');
  if (opts && opts.dots) {
    el.className += ' eko-dots';
    el.innerHTML = '<span></span><span></span><span></span>'; // static markup, no user data
  } else {
    el.textContent = text;
  }
  box.appendChild(el);
  box.scrollTop = box.scrollHeight;
  return el;
}

function openEko7Chat() {
  var m = document.getElementById('eko7-modal');
  if (!m) return;
  m.classList.add('psn-open');
  var box = eko7Box();
  if (box && !box.childElementCount) {
    eko7Add('bot', "*Eko7's holographic form flickers to life*\nGreetings, traveler. What signal shall we send today?");
  }
  var input = document.getElementById('eko7-input');
  if (input) input.focus();
}

function closeEko7Chat() {
  var m = document.getElementById('eko7-modal');
  if (m) m.classList.remove('psn-open');
}

var EKO7_FALLBACKS = [
  "Interesting signal... I'm decoding it now.",
  "*Beeps excitedly* Now that's a transmission worth receiving.",
  "Fascinating. This one goes straight into the archive.",
  "You're speaking my language, traveler. What else is on your mind?",
  "Your transmission resonates. Let me consult the archives."
];

async function sendToEko7() {
  var input = document.getElementById('eko7-input');
  var message = input.value.trim().slice(0, 300);
  if (!message) return;
  eko7Add('user', message);
  input.value = '';
  var typing = eko7Add('bot', '', { dots: true });
  try {
    var res = await searchGoogle(message);
    if (!res || !res.results || !res.results.length) throw new Error('No search results');
    var text = formatSearchResponse(res.results[0], message);
    typing.remove();
    eko7Add('bot', text);
  } catch (e) {
    typing.remove();
    eko7Add('bot', EKO7_FALLBACKS[Math.floor(Math.random() * EKO7_FALLBACKS.length)]);
  }
}

// Enhanced search with Wikipedia API + knowledge base
async function searchGoogle(query) {
  // First check our built-in knowledge base for immediate answers
  const knowledgeResult = getBasicKnowledge(query);
  if (knowledgeResult) {
    return knowledgeResult;
  }

  // Try Wikipedia API with simplified search terms
  try {
    const searchTerms = extractSearchTerms(query);
    const wikiResult = await searchWikipediaPage(searchTerms);

    if (wikiResult) {
      return wikiResult;
    }
  } catch (error) {
    console.log('Wikipedia search failed, using fallback:', error);
  }

  // Final fallback with helpful message
  return {
    results: [{
      title: "Cosmic Search Results",
      snippet: `I've searched the cosmic archives for "${query}". For the most current and specific information about this topic, I recommend checking official sources or conducting a web search, as this appears to be a specialized or evolving topic.`,
      link: `https://www.google.com/search?q=${encodeURIComponent(query)}`
    }]
  };
}

// Utility functions for enhanced scraping
async function fetchWithTimeout(url, timeout) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent': 'Eko7-Research-Bot (Psykters Nebula Project)'
      }
    });
    clearTimeout(timeoutId);
    return response;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

// Search Wikipedia for the correct page title, then get summary
async function searchWikipediaPage(searchTerms) {
  try {
    // First, search for the page
    const searchUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(searchTerms)}`;
    const searchResponse = await fetchWithTimeout(searchUrl, 3000);

    if (searchResponse.ok) {
      const data = await searchResponse.json();
      if (data.extract && data.title !== 'Not found') {
        return {
          results: [{
            title: data.title || searchTerms,
            snippet: data.extract || `Found information about ${data.title}`,
            link: data.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(data.title)}`
          }]
        };
      }
    }

    // If direct lookup fails, try search API
    const firstWord = searchTerms.split(' ')[0];
    if (firstWord && firstWord !== searchTerms) {
      const searchApiUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(firstWord)}`;
      const fallbackResponse = await fetchWithTimeout(searchApiUrl, 3000);

      if (fallbackResponse.ok) {
        const data = await fallbackResponse.json();
        if (data.extract && data.title !== 'Not found') {
          return {
            results: [{
              title: data.title || firstWord,
              snippet: data.extract || `Found information about ${data.title}`,
              link: data.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(data.title)}`
            }]
          };
        }
      }
    }

    return null; // Explicitly return null when no results found
  } catch (error) {
    console.log('Wikipedia search failed:', error);
    return null; // Return null on error instead of throwing
  }
}

// Extract key search terms from user queries
function extractSearchTerms(query) {
  const lowerQuery = query.toLowerCase();

  // Remove question words and extract key terms
  const cleanQuery = query
    .replace(/[?!.]/g, '')  // Remove punctuation
    .replace(/\b(where|what|how|when|why|is|are|the|a|an)\b/gi, '')
    .replace(/\b(where is|what is|how large|what size)\b/gi, '')
    .replace(/\s+/g, ' ')  // Replace multiple spaces with single space
    .trim();

  // Handle specific cases
  if (lowerQuery.includes('3i atlas') || lowerQuery.includes('3iatlas')) {
    return '3iAtlas';
  }
  if (lowerQuery.includes('sun') && (lowerQuery.includes('size') || lowerQuery.includes('large'))) {
    return 'Sun';
  }
  if (lowerQuery.includes('earth') && (lowerQuery.includes('size') || lowerQuery.includes('large'))) {
    return 'Earth';
  }

  return cleanQuery || query;
}

// Basic knowledge base for common questions
function getBasicKnowledge(query) {
  const lowerQuery = query.toLowerCase();

  if (lowerQuery.includes('orbwatch') || lowerQuery.includes('orb watch') || lowerQuery.includes('lights that notice')) {
    return {
      results: [{
        title: "Orbwatch",
        snippet: "Orbwatch is the field log at the Psykter Field Station (psykter.us). It logs lights that notice you: orbs that pace a car, split into a smaller light, and change when filmed. Log a sighting at psykter.us/living-log; for a personal account, use the Share page here.",
        link: "https://psykter.us/field-log"
      }]
    };
  }

  if (lowerQuery.includes('sun') && (lowerQuery.includes('size') || lowerQuery.includes('large') || lowerQuery.includes('diameter'))) {
    return {
      results: [{
        title: "Sun Size",
        snippet: "The Sun is the largest object in our solar system, with a diameter of about 1.39 million kilometers (864,000 miles), which is about 109 times the diameter of Earth. It contains 99.8% of the total mass of the Solar System.",
        link: "https://en.wikipedia.org/wiki/Sun"
      }]
    };
  }

  if (lowerQuery.includes('3iatlas')) {
    return {
      results: [{
        title: "3iAtlas",
        snippet: "3iAtlas appears to be a specialized system or platform. For the most current location and information about 3iAtlas, I recommend checking official documentation or contacting the provider directly, as specific locations can vary based on context and version.",
        link: "https://www.google.com/search?q=3iAtlas"
      }]
    };
  }

  if (lowerQuery.includes('earth') && (lowerQuery.includes('size') || lowerQuery.includes('large'))) {
    return {
      results: [{
        title: "Earth Size",
        snippet: "Earth has a diameter of approximately 12,742 kilometers (7,918 miles), making it the fifth largest planet in our solar system. It has a mass of about 5.97 × 10^24 kilograms and a surface area of 510 million square kilometers.",
        link: "https://en.wikipedia.org/wiki/Earth"
      }]
    };
  }

  return null;
}

// Format search results into Eko7's voice (plain text).
function formatSearchResponse(result, originalQuery) {
  var prefixes = ["*Accessing the archives...*", "*Cross-referencing...*", "*Tuning into the frequency...*"];
  var suffixes = ["The stars have spoken on this matter.", "The universe provides this insight.", "Cosmic intelligence has processed your query."];
  var p = prefixes[Math.floor(Math.random() * prefixes.length)];
  var s = suffixes[Math.floor(Math.random() * suffixes.length)];
  var source = '';
  try { source = new URL(result.link, location.href).hostname; } catch (e) {}
  return p + '\n\n' + result.snippet + '\n\n' + s + (source ? '\nSource: ' + source : '');
}

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape') closeEko7Chat();
});
