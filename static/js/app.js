// State management
let releaseNotesData = null;
let selectedItem = null;
let currentTemplateStyle = 'professional';

// DOM elements
const elTimeline = document.getElementById('timeline');
const elBtnRefresh = document.getElementById('btn-refresh');
const elSyncTime = document.getElementById('sync-time');
const elTotalCount = document.getElementById('total-count');
const elSearchInput = document.getElementById('search-input');
const elFilterChips = document.querySelectorAll('.chip');
const elAlertContainer = document.getElementById('alert-container');
const elToast = document.getElementById('toast');
const elToastMessage = document.getElementById('toast-message');

// Tweet composer elements
const elTweetEmptyState = document.getElementById('tweet-empty-state');
const elTweetCurator = document.getElementById('tweet-curator');
const elBtnDeselect = document.getElementById('btn-deselect');
const elBtnResetDraft = document.getElementById('btn-reset-draft');
const elBtnTemplates = document.querySelectorAll('.btn-template');
const elTweetTextarea = document.getElementById('tweet-textarea');
const elCharCount = document.getElementById('char-count');
const elCharProgress = document.getElementById('char-progress');
const elCharWarning = document.getElementById('char-warning');
const elOriginalLink = document.getElementById('original-link');
const elPreviewText = document.getElementById('preview-text');
const elBtnCopyTweet = document.getElementById('btn-copy-tweet');
const elBtnShareTwitter = document.getElementById('btn-share-twitter');

// Progress ring configuration
const RING_RADIUS = 10;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;
if (elCharProgress) {
    elCharProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE} ${RING_CIRCUMFERENCE}`;
    elCharProgress.style.strokeDashoffset = RING_CIRCUMFERENCE;
}

// -------------------------------------------------------------
// EVENT LISTENERS
// -------------------------------------------------------------
document.addEventListener('DOMContentLoaded', () => {
    fetchReleaseNotes(false);
    
    elBtnRefresh.addEventListener('click', () => fetchReleaseNotes(true));
    elSearchInput.addEventListener('input', filterTimeline);
    
    elFilterChips.forEach(chip => {
        chip.addEventListener('click', (e) => {
            elFilterChips.forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            filterTimeline();
        });
    });

    elBtnDeselect.addEventListener('click', deselectCard);
    elBtnResetDraft.addEventListener('click', resetDraftToTemplate);
    
    elBtnTemplates.forEach(btn => {
        btn.addEventListener('click', () => {
            elBtnTemplates.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            currentTemplateStyle = btn.dataset.style;
            applyTemplate();
        });
    });

    elTweetTextarea.addEventListener('input', handleTextareaInput);
    elBtnCopyTweet.addEventListener('click', copyTweetToClipboard);
    elBtnShareTwitter.addEventListener('click', shareOnTwitter);
});

// -------------------------------------------------------------
// API OPERATIONS
// -------------------------------------------------------------
async function fetchReleaseNotes(force = false) {
    // Show loading state
    elBtnRefresh.classList.add('spinning');
    elBtnRefresh.disabled = true;
    
    // Clear alerts
    elAlertContainer.classList.add('hidden');
    elAlertContainer.innerHTML = '';

    // If forcing refresh, show loading shimmers on timeline
    if (force) {
        elTimeline.innerHTML = `
            <div class="shimmer-card">
                <div class="shimmer shimmer-date"></div>
                <div class="shimmer shimmer-header"></div>
                <div class="shimmer shimmer-p1"></div>
                <div class="shimmer shimmer-p2"></div>
            </div>
            <div class="shimmer-card">
                <div class="shimmer shimmer-date"></div>
                <div class="shimmer shimmer-header"></div>
                <div class="shimmer shimmer-p1"></div>
            </div>
        `;
    }

    try {
        const response = await fetch(`/api/release-notes${force ? '?force=true' : ''}`);
        const result = await response.json();

        if (result.success) {
            releaseNotesData = result.data;
            
            // If API returned warning (e.g. Google feed was down but returned cache)
            if (result.warning) {
                showAlert(result.warning, 'warning');
            }

            renderTimeline(releaseNotesData);
            updateDashboard(releaseNotesData);
        } else {
            throw new Error(result.error || 'Unknown error occurred while fetching release notes.');
        }
    } catch (error) {
        console.error('Error fetching release notes:', error);
        showAlert(`Failed to fetch release notes: ${error.message}. Please try again later.`, 'error');
        elTimeline.innerHTML = `
            <div class="no-results">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="12" y1="8" x2="12" y2="12"></line>
                    <line x1="12" y1="16" x2="12.01" y2="16"></line>
                </svg>
                <h3>Unable to Load Feed</h3>
                <p>We encountered an issue connecting to the BigQuery feeds. Click 'Refresh Notes' to try again.</p>
            </div>
        `;
    } finally {
        elBtnRefresh.classList.remove('spinning');
        elBtnRefresh.disabled = false;
    }
}

// -------------------------------------------------------------
// TIMELINE RENDERING
// -------------------------------------------------------------
function renderTimeline(data) {
    if (!data || !data.entries || data.entries.length === 0) {
        elTimeline.innerHTML = `
            <div class="no-results">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path>
                </svg>
                <h3>No Release Notes Found</h3>
                <p>We couldn't retrieve any release notes from the BigQuery Feed.</p>
            </div>
        `;
        return;
    }

    elTimeline.innerHTML = '';

    data.entries.forEach((entry, entryIndex) => {
        // Skip entry if it has no parsed change items
        if (!entry.items || entry.items.length === 0) return;

        const elDateGroup = document.createElement('div');
        elDateGroup.className = 'date-group';
        elDateGroup.dataset.date = entry.title;

        // Render Date Header
        const elDateHeader = document.createElement('div');
        elDateHeader.className = 'date-header';
        elDateHeader.innerHTML = `${entry.title}`;
        elDateGroup.appendChild(elDateHeader);

        // Render individual release items inside date group
        entry.items.forEach((item, itemIndex) => {
            const elCard = document.createElement('div');
            elCard.className = 'release-card';
            
            // Unique ID for selection state tracking
            const cardId = `card-${entryIndex}-${itemIndex}`;
            elCard.dataset.cardId = cardId;
            
            // Save metadata inside DOM node for retrieval
            elCard.dataset.type = item.type;
            elCard.dataset.contentHtml = item.content_html;
            elCard.dataset.contentText = item.content_text;
            elCard.dataset.link = entry.link;
            elCard.dataset.date = entry.title;

            // Set badge theme
            const typeLower = item.type.toLowerCase();
            let badgeClass = 'badge-feature';
            if (typeLower.includes('issue')) badgeClass = 'badge-issue';
            else if (typeLower.includes('change')) badgeClass = 'badge-changed';
            else if (typeLower.includes('deprecat')) badgeClass = 'badge-deprecated';
            else if (typeLower.includes('announc')) badgeClass = 'badge-announcement';

            elCard.innerHTML = `
                <div class="card-top">
                    <span class="badge ${badgeClass}">${item.type}</span>
                    <div class="select-indicator">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                    </div>
                </div>
                <div class="card-content">
                    ${item.content_html}
                </div>
            `;

            // Restore selection if this card is currently selected
            if (selectedItem && selectedItem.id === cardId) {
                elCard.classList.add('selected');
            }

            // Click listener for card selection
            elCard.addEventListener('click', (e) => {
                // Don't select if user clicked a link inside the card
                if (e.target.tagName === 'A') return;
                
                selectCard(elCard);
            });

            elDateGroup.appendChild(elCard);
        });

        elTimeline.appendChild(elDateGroup);
    });

    // Apply active filters and searches
    filterTimeline();
}

// -------------------------------------------------------------
// FILTER & SEARCH LOGIC
// -------------------------------------------------------------
function filterTimeline() {
    const searchVal = elSearchInput.value.toLowerCase().trim();
    const activeChip = document.querySelector('.chip.active');
    const filterType = activeChip ? activeChip.dataset.type : 'all';

    const dateGroups = elTimeline.querySelectorAll('.date-group');
    let visibleCardsCount = 0;

    dateGroups.forEach(group => {
        const cards = group.querySelectorAll('.release-card');
        let groupHasVisibleCards = false;

        cards.forEach(card => {
            const cardType = card.dataset.type.toLowerCase();
            const cardText = card.dataset.contentText.toLowerCase();
            
            // Check filters
            const matchesType = (filterType === 'all') || 
                                (filterType === 'feature' && cardType.includes('feature')) ||
                                (filterType === 'issue' && cardType.includes('issue')) ||
                                (filterType === 'changed' && cardType.includes('change')) ||
                                (filterType === 'deprecated' && cardType.includes('deprecat'));
            
            const matchesSearch = cardText.includes(searchVal) || cardType.includes(searchVal);

            if (matchesType && matchesSearch) {
                card.classList.remove('hidden');
                groupHasVisibleCards = true;
                visibleCardsCount++;
            } else {
                card.classList.add('hidden');
            }
        });

        // Hide date group entirely if it has no matching cards
        if (groupHasVisibleCards) {
            group.classList.remove('hidden');
        } else {
            group.classList.add('hidden');
        }
    });

    // Handle no matching results
    const existingNoMatch = elTimeline.querySelector('.no-match-placeholder');
    if (visibleCardsCount === 0 && releaseNotesData) {
        if (!existingNoMatch) {
            const elNoMatch = document.createElement('div');
            elNoMatch.className = 'no-match-placeholder no-results';
            elNoMatch.innerHTML = `
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <circle cx="11" cy="11" r="8"></circle>
                    <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                </svg>
                <h3>No Matching Updates</h3>
                <p>Try clearing your search keyword or selecting a different filter category.</p>
            `;
            elTimeline.appendChild(elNoMatch);
        }
    } else if (existingNoMatch) {
        existingNoMatch.remove();
    }
}

// -------------------------------------------------------------
// CARD SELECTION OPERATIONS
// -------------------------------------------------------------
function selectCard(cardElement) {
    const isAlreadySelected = cardElement.classList.contains('selected');
    
    // Clear existing selection
    const allCards = elTimeline.querySelectorAll('.release-card');
    allCards.forEach(c => c.classList.remove('selected'));

    if (isAlreadySelected) {
        deselectCard();
        return;
    }

    // Select new card
    cardElement.classList.add('selected');
    selectedItem = {
        id: cardElement.dataset.cardId,
        type: cardElement.dataset.type,
        contentText: cardElement.dataset.contentText,
        link: cardElement.dataset.link,
        date: cardElement.dataset.date
    };

    // Load composer layout
    elTweetEmptyState.classList.add('hidden');
    elTweetCurator.classList.remove('hidden');

    // Update original link details
    elOriginalLink.href = selectedItem.link;
    elOriginalLink.querySelector('span').innerText = `docs.cloud.google.com (${selectedItem.date})`;

    // Reset template selection & apply
    applyTemplate();

    // Scroll composer into view for mobile screens
    if (window.innerWidth <= 1024) {
        elTweetCurator.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

function deselectCard() {
    const allCards = elTimeline.querySelectorAll('.release-card');
    allCards.forEach(c => c.classList.remove('selected'));
    
    selectedItem = null;
    
    elTweetEmptyState.classList.remove('hidden');
    elTweetCurator.classList.add('hidden');
    elTweetTextarea.value = '';
}

// -------------------------------------------------------------
// TWEET STATION COMPOSER OPERATIONS
// -------------------------------------------------------------
function applyTemplate() {
    if (!selectedItem) return;

    const { date, type, contentText, link } = selectedItem;
    
    // Clean text: replace multiple newlines/whitespace with clean spacing
    let cleanText = contentText
        .replace(/\s+/g, ' ')
        .trim();

    // Calculate maximum available characters for content text to avoid exceeding 280
    // Standard template patterns boilerplate lengths
    let draftText = '';
    const hashtagBlock = '\n\n#GoogleCloud #BigQuery';
    
    if (currentTemplateStyle === 'professional') {
        const prefix = `📢 BQ Release (${date}) | ${type}\n\n`;
        const suffix = `\n\nDetails: ${link}`;
        const boilerplateLen = prefix.length + suffix.length;
        const maxContentLen = 280 - boilerplateLen;

        let summary = cleanText;
        if (summary.length > maxContentLen) {
            summary = summary.substring(0, maxContentLen - 3) + '...';
        }
        draftText = `${prefix}${summary}${suffix}`;

    } else if (currentTemplateStyle === 'hype') {
        const prefix = `🔥 New BigQuery ${type}! (${date})\n\n`;
        const suffix = `\n\nRead more: ${link}${hashtagBlock}`;
        const boilerplateLen = prefix.length + suffix.length;
        const maxContentLen = 280 - boilerplateLen;

        let summary = cleanText;
        if (summary.length > maxContentLen) {
            summary = summary.substring(0, maxContentLen - 3) + '...';
        }
        draftText = `${prefix}${summary}${suffix}`;

    } else if (currentTemplateStyle === 'short') {
        const prefix = `BigQuery Release notes (${date}): `;
        const suffix = `\n\nLink: ${link}`;
        const boilerplateLen = prefix.length + suffix.length;
        const maxContentLen = 280 - boilerplateLen;

        let summary = cleanText;
        if (summary.length > maxContentLen) {
            summary = summary.substring(0, maxContentLen - 3) + '...';
        }
        draftText = `${prefix}${summary}${suffix}`;
    }

    elTweetTextarea.value = draftText;
    updateComposerStatus(draftText);
}

function resetDraftToTemplate() {
    applyTemplate();
    showToast('Reset draft to template!');
}

function handleTextareaInput(e) {
    const text = e.target.value;
    updateComposerStatus(text);
}

function updateComposerStatus(text) {
    const textLength = text.length;
    elCharCount.innerText = `${textLength} / 280`;

    // Update Progress Ring Visuals
    const percentage = Math.min(textLength / 280, 1);
    const dashoffset = RING_CIRCUMFERENCE - (percentage * RING_CIRCUMFERENCE);
    elCharProgress.style.strokeDashoffset = dashoffset;

    // Visual indicators for thresholds
    if (textLength > 280) {
        elCharProgress.style.stroke = '#ef4444'; // Red
        elCharCount.style.color = '#ef4444';
        elCharWarning.classList.remove('hidden');
        elBtnShareTwitter.disabled = true;
        elBtnShareTwitter.style.opacity = '0.5';
        elBtnShareTwitter.style.cursor = 'not-allowed';
    } else if (textLength > 250) {
        elCharProgress.style.stroke = '#f59e0b'; // Amber warning
        elCharCount.style.color = '#f59e0b';
        elCharWarning.classList.add('hidden');
        elBtnShareTwitter.disabled = false;
        elBtnShareTwitter.style.opacity = '1';
        elBtnShareTwitter.style.cursor = 'pointer';
    } else {
        elCharProgress.style.stroke = '#8b5cf6'; // Indigo default
        elCharCount.style.color = 'var(--text-muted)';
        elCharWarning.classList.add('hidden');
        elBtnShareTwitter.disabled = false;
        elBtnShareTwitter.style.opacity = '1';
        elBtnShareTwitter.style.cursor = 'pointer';
    }

    // Update X live preview card text
    if (text.trim() === '') {
        elPreviewText.innerHTML = `<span style="color: var(--text-muted); font-style: italic;">Draft is empty...</span>`;
    } else {
        // Render links in preview card text as blue highlight
        const urlRegex = /(https?:\/\/[^\s]+)/g;
        const formattedText = text.replace(urlRegex, (url) => `<span class="detail-link" style="color: #1d9bf0; cursor: default;">${url}</span>`);
        elPreviewText.innerHTML = formattedText;
    }
}

// -------------------------------------------------------------
// POSTING & SHARING ACTIONS
// -------------------------------------------------------------
function copyTweetToClipboard() {
    const text = elTweetTextarea.value;
    if (!text) return;

    navigator.clipboard.writeText(text)
        .then(() => {
            showToast('Draft copied to clipboard!');
        })
        .catch(err => {
            console.error('Could not copy text: ', err);
            showToast('Failed to copy text.');
        });
}

function shareOnTwitter() {
    const text = elTweetTextarea.value;
    if (!text || text.length > 280) return;

    const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(twitterUrl, '_blank', 'noopener,noreferrer');
}

// -------------------------------------------------------------
// UI UTILITIES
// -------------------------------------------------------------
function updateDashboard(data) {
    // Sync time format
    const now = new Date(data.last_fetched * 1000);
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    elSyncTime.innerText = timeStr;

    // Count updates
    let count = 0;
    if (data.entries) {
        data.entries.forEach(e => {
            if (e.items) count += e.items.length;
        });
    }
    elTotalCount.innerText = count;
}

function showAlert(message, type) {
    elAlertContainer.className = `alert-container alert-${type}`;
    elAlertContainer.innerHTML = `
        <span>${message}</span>
        <button class="btn-text" style="color: currentColor; margin-left: 10px;" onclick="document.getElementById('alert-container').classList.add('hidden')">Dismiss</button>
    `;
    elAlertContainer.classList.remove('hidden');
}

function showToast(message) {
    elToastMessage.innerText = message;
    elToast.classList.remove('hidden');
    
    // Auto fadeout after 2 seconds
    setTimeout(() => {
        elToast.classList.add('hidden');
    }, 2000);
}
