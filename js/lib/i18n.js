/* Spoken-output languages.
 *
 * Only what the board says aloud is translated: clues, feedback and
 * announcements. The crossword itself (grid, answers, letters, coordinates)
 * stays English, and so does the operator setup panel.
 */

import { CLUES_HI } from '../data/clues-hi.js';
import { CLUES_MR } from '../data/clues-mr.js';

export const LANGUAGES = {
  en: { name: 'English', native: 'English', tts: 'en-US' },
  hi: { name: 'Hindi', native: 'हिंदी', tts: 'hi-IN' },
  mr: { name: 'Marathi', native: 'मराठी', tts: 'mr-IN' },
};

export function normalizeLang(lang) {
  return Object.prototype.hasOwnProperty.call(LANGUAGES, lang) ? lang : 'en';
}

const CLUES = { hi: CLUES_HI, mr: CLUES_MR };

/* Mirrors clueFor() in generator.js: cluePick 1 is the second clue. */
export function clueText(slot, lang) {
  const table = CLUES[normalizeLang(lang)];
  const entry = table && slot?.word ? table[slot.word] : null;
  if (!entry) return slot?.clue || '';
  const text = slot.cluePick === 1 ? entry[1] : entry[0];
  return text || entry[0] || slot.clue || '';
}

const EN = {
  across: 'across',
  down: 'down',
  blocked: 'blocked',
  blank: 'blank',
  noClueAtCell: (dir) => `There is no ${dir} clue at this cell.`,
  blockedCell: 'That is a blocked cell.',
  noClueStarts: 'No clue starts at that cell.',
  selectLetterCell: 'Select a letter cell to hear a clue.',
  clueIntro: (number, dir, len, clue) => `Number ${number}, ${dir}, ${len} letters. ${clue}`,
  selectCellFirst: 'Select a cell first.',
  letterNotEntered: 'That letter could not be entered.',
  letterCorrect: (letter) => `${letter}, correct.`,
  letterWrong: (letter) => `${letter}, not correct. Try another letter.`,
  complete: (time) => `The crossword is complete. Well done. Time ${time}.`,
  selectThenAnswerOrLetter: 'Select a cell first, then say the full answer or one letter.',
  selectClueThenAnswer: 'Select a cell in the clue first, then say the complete answer.',
  wrongLength: (expected, actual) => `That clue needs ${expected} letters. I heard ${actual}. Nothing was entered.`,
  answerFailed: 'I could not enter that answer. Select a cell in the clue and try again.',
  wordAllCorrect: (word, total) => `${word} entered. All ${total} letters are correct.`,
  wordSomeCorrect: (word, correct, total) => `${word} entered. ${correct} of ${total} letters are correct. Try again if needed.`,
  status: (correct, total, wrong, empty) => `${correct} of ${total} letters correct, ${wrong} wrong, ${empty} empty.`,
  solved: (time) => `Every letter is correct. The crossword is complete! ${time}.`,
  checkResult: (correct, wrong, empty, open) => `${correct} correct, ${wrong} wrong, and ${empty} empty. ${open} clues still need work.`,
  modelReady: 'The speech model is ready. You can use the microphone now.',
  voiceUnsupported: 'Voice input is not supported in this browser.',
  modelDownloading: 'The speech model is still downloading. Wait for it to finish, then hold MIC again.',
  modelNotReady: 'Voice input is not ready yet. Download the on-device speech model first, then try again.',
  heardNothing: 'I did not hear anything. Check that Windows is using the correct microphone, that this site is allowed to use it, and that the recognition language matches your accent. Then hold MIC and say the complete answer clearly.',
  micWorks: (text) => `The microphone works. I heard: ${text}.`,
  speakLetterOnly: 'Select a cell first, then speak only its letter.',
  notUnderstoodCell: 'I did not understand. Say a cell coordinate to hear its clue.',
  notUnderstoodAnswer: 'I did not understand. Say the complete answer for the selected clue.',
  notUnderstoodHelp: 'I did not understand. Say a cell such as D three, or say help.',
  newPuzzleConfirm: 'Say new puzzle again within eight seconds to confirm.',
  newPuzzleReady: 'A new crossword is ready.',
  newPuzzleFailed: 'A new puzzle could not be generated.',
  readRow: (row, items) => `Row ${row}. ${items}.`,
  readBoardRow: (row, items) => `Row ${row}: ${items}.`,
  noSuchClue: (number, dir) => `There is no clue ${number} ${dir}.`,
  selectionCleared: 'Selection cleared.',
  help: [
    'Select a cell to hear its clue, or hold MIC and say a cell such as D three, then release.',
    'After selecting a cell in a clue, hold MIC, say the complete answer, and release to fill the clue.',
    'You can also say a single letter for the highlighted cell. Entered letters remain visible and are confirmed aloud.',
    'Say check, repeat, deselect, or new puzzle.',
    'To change the spoken language, say Hindi, Marathi or English.',
  ].join(' '),
  whereNone: 'No cell selected.',
  whereBlocked: 'Blocked cell.',
  whereCell: (row, col) => `Row ${row}, column ${col}.`,
  whereSlot: (number, dir, pos, len) => `${number} ${dir}, letter ${pos} of ${len}.`,
  languageChanged: 'Spoken language is now English.',
  scaleSaved: 'Screen scale saved. Verify the one hundred millimetre ruler against a physical ruler.',
  alignTest: 'Alignment test. All apertures should glow green.',
  testVoice: 'Voice output is ready. Select a cell to hear its clue.',
  seedInvalid: 'Enter a non-negative integer seed, or leave it blank for a random puzzle.',
  seedGenerated: (seed) => `Puzzle generated from seed ${seed}.`,
  seedFailed: 'The requested puzzle could not be generated.',
  fullscreenFailed: 'Fullscreen is unavailable. The board remains at its saved physical scale.',
  micError: {
    'not-allowed': 'Microphone access is blocked for this site. Open its Site settings in Chrome, set Microphone to Allow, then reload.',
    'no-speech': 'No speech came through. Check microphone access and the recognition language, then say the complete answer clearly.',
    network: 'Speech recognition needs a network connection. Check the connection and try again.',
    'audio-capture': 'No microphone was found. Connect a microphone and try again.',
    'language-not-supported': 'This recognition language is not available. Choose another language in setup.',
    other: 'Speech recognition stopped. Hold the MIC button and try again.',
  },
};

const HI = {
  across: 'आड़ा',
  down: 'खड़ा',
  blocked: 'बंद',
  blank: 'खाली',
  noClueAtCell: (dir) => `इस खाने में कोई ${dir} संकेत नहीं है।`,
  blockedCell: 'यह खाना बंद है।',
  noClueStarts: 'इस खाने से कोई संकेत शुरू नहीं होता।',
  selectLetterCell: 'संकेत सुनने के लिए कोई अक्षर वाला खाना चुनें।',
  clueIntro: (number, dir, len, clue) => `संख्या ${number}, ${dir}, ${len} अक्षर। ${clue}`,
  selectCellFirst: 'पहले कोई खाना चुनें।',
  letterNotEntered: 'यह अक्षर भरा नहीं जा सका।',
  letterCorrect: (letter) => `${letter}, सही।`,
  letterWrong: (letter) => `${letter}, सही नहीं है। कोई दूसरा अक्षर आज़माएँ।`,
  complete: (time) => `वर्ग पहेली पूरी हो गई। बहुत बढ़िया। समय ${time}।`,
  selectThenAnswerOrLetter: 'पहले कोई खाना चुनें, फिर पूरा उत्तर या एक अक्षर बोलें।',
  selectClueThenAnswer: 'पहले संकेत का कोई खाना चुनें, फिर पूरा उत्तर बोलें।',
  wrongLength: (expected, actual) => `इस संकेत के लिए ${expected} अक्षर चाहिए। मैंने ${actual} सुने। कुछ भी भरा नहीं गया।`,
  answerFailed: 'मैं यह उत्तर नहीं भर सका। संकेत का कोई खाना चुनें और फिर से कोशिश करें।',
  wordAllCorrect: (word, total) => `${word} भर दिया गया। सभी ${total} अक्षर सही हैं।`,
  wordSomeCorrect: (word, correct, total) => `${word} भर दिया गया। ${total} में से ${correct} अक्षर सही हैं। ज़रूरत हो तो फिर से कोशिश करें।`,
  status: (correct, total, wrong, empty) => `${total} में से ${correct} अक्षर सही, ${wrong} गलत, ${empty} खाली।`,
  solved: (time) => `हर अक्षर सही है। वर्ग पहेली पूरी हो गई! ${time}।`,
  checkResult: (correct, wrong, empty, open) => `${correct} सही, ${wrong} गलत, और ${empty} खाली। ${open} संकेत अभी बाकी हैं।`,
  modelReady: 'स्पीच मॉडल तैयार है। अब आप माइक्रोफ़ोन का उपयोग कर सकते हैं।',
  voiceUnsupported: 'इस ब्राउज़र में आवाज़ से इनपुट उपलब्ध नहीं है।',
  modelDownloading: 'स्पीच मॉडल अभी डाउनलोड हो रहा है। उसके पूरा होने तक रुकें, फिर माइक दोबारा दबाकर रखें।',
  modelNotReady: 'आवाज़ से इनपुट अभी तैयार नहीं है। पहले स्पीच मॉडल डाउनलोड करें, फिर कोशिश करें।',
  heardNothing: 'मुझे कुछ सुनाई नहीं दिया। जाँचें कि सही माइक्रोफ़ोन चुना है और इस साइट को उसकी अनुमति है। फिर माइक दबाकर रखें और पूरा उत्तर साफ़ बोलें।',
  micWorks: (text) => `माइक्रोफ़ोन काम कर रहा है। मैंने सुना: ${text}।`,
  speakLetterOnly: 'पहले कोई खाना चुनें, फिर केवल उसका अक्षर बोलें।',
  notUnderstoodCell: 'मैं समझ नहीं पाया। संकेत सुनने के लिए किसी खाने का नाम बोलें।',
  notUnderstoodAnswer: 'मैं समझ नहीं पाया। चुने गए संकेत का पूरा उत्तर बोलें।',
  notUnderstoodHelp: 'मैं समझ नहीं पाया। D तीन जैसा कोई खाना बोलें, या help बोलें।',
  newPuzzleConfirm: 'पुष्टि के लिए आठ सेकंड के अंदर new puzzle फिर से बोलें।',
  newPuzzleReady: 'नई वर्ग पहेली तैयार है।',
  newPuzzleFailed: 'नई पहेली नहीं बनाई जा सकी।',
  readRow: (row, items) => `पंक्ति ${row}। ${items}।`,
  readBoardRow: (row, items) => `पंक्ति ${row}: ${items}।`,
  noSuchClue: (number, dir) => `संकेत ${number} ${dir} मौजूद नहीं है।`,
  selectionCleared: 'चयन हटा दिया गया।',
  help: [
    'किसी खाने को चुनकर उसका संकेत सुनें, या माइक दबाकर रखें और D तीन जैसा खाना बोलें, फिर छोड़ दें।',
    'संकेत का खाना चुनने के बाद माइक दबाकर रखें, पूरा उत्तर बोलें और छोड़ दें।',
    'आप चुने गए खाने के लिए एक अक्षर भी बोल सकते हैं। भरे गए अक्षर दिखते रहते हैं और बोलकर बताए जाते हैं।',
    'check, repeat, deselect या new puzzle बोलें।',
    'बोली जाने वाली भाषा बदलने के लिए Hindi, Marathi या English बोलें।',
  ].join(' '),
  whereNone: 'कोई खाना नहीं चुना गया है।',
  whereBlocked: 'बंद खाना।',
  whereCell: (row, col) => `पंक्ति ${row}, कॉलम ${col}।`,
  whereSlot: (number, dir, pos, len) => `${number} ${dir}, ${len} में से अक्षर ${pos}।`,
  languageChanged: 'अब बोली जाने वाली भाषा हिंदी है।',
  scaleSaved: 'स्क्रीन स्केल सहेज लिया गया। सौ मिलीमीटर के रूलर को असली रूलर से मिलाकर देखें।',
  alignTest: 'संरेखण परीक्षण। सभी खाने हरे चमकने चाहिए।',
  testVoice: 'आवाज़ तैयार है। संकेत सुनने के लिए कोई खाना चुनें।',
  seedInvalid: 'शून्य या उससे बड़ी पूर्ण संख्या डालें, या रैंडम पहेली के लिए खाली छोड़ दें।',
  seedGenerated: (seed) => `सीड ${seed} से पहेली बनाई गई।`,
  seedFailed: 'माँगी गई पहेली नहीं बनाई जा सकी।',
  fullscreenFailed: 'फ़ुलस्क्रीन उपलब्ध नहीं है। बोर्ड अपने सहेजे गए आकार में ही रहेगा।',
  micError: {
    'not-allowed': 'इस साइट के लिए माइक्रोफ़ोन बंद है। Chrome की साइट सेटिंग में माइक्रोफ़ोन को अनुमति दें, फिर पेज दोबारा खोलें।',
    'no-speech': 'कोई आवाज़ नहीं आई। माइक्रोफ़ोन की अनुमति और पहचान की भाषा जाँचें, फिर पूरा उत्तर साफ़ बोलें।',
    network: 'आवाज़ पहचानने के लिए इंटरनेट चाहिए। कनेक्शन जाँचें और फिर कोशिश करें।',
    'audio-capture': 'कोई माइक्रोफ़ोन नहीं मिला। माइक्रोफ़ोन लगाएँ और फिर कोशिश करें।',
    'language-not-supported': 'पहचान की यह भाषा उपलब्ध नहीं है। सेटअप में दूसरी भाषा चुनें।',
    other: 'आवाज़ पहचानना रुक गया। माइक बटन दबाकर रखें और फिर कोशिश करें।',
  },
};

const MR = {
  across: 'आडवे',
  down: 'उभे',
  blocked: 'बंद',
  blank: 'रिकामे',
  noClueAtCell: (dir) => `या चौकटीत कोणताही ${dir} संकेत नाही.`,
  blockedCell: 'ही चौकट बंद आहे.',
  noClueStarts: 'या चौकटीपासून कोणताही संकेत सुरू होत नाही.',
  selectLetterCell: 'संकेत ऐकण्यासाठी अक्षराची एखादी चौकट निवडा.',
  clueIntro: (number, dir, len, clue) => `क्रमांक ${number}, ${dir}, ${len} अक्षरे. ${clue}`,
  selectCellFirst: 'आधी एखादी चौकट निवडा.',
  letterNotEntered: 'हे अक्षर भरता आले नाही.',
  letterCorrect: (letter) => `${letter}, बरोबर.`,
  letterWrong: (letter) => `${letter}, बरोबर नाही. दुसरे अक्षर वापरून पाहा.`,
  complete: (time) => `शब्दकोडे पूर्ण झाले. शाब्बास. वेळ ${time}.`,
  selectThenAnswerOrLetter: 'आधी एखादी चौकट निवडा, मग पूर्ण उत्तर किंवा एक अक्षर बोला.',
  selectClueThenAnswer: 'आधी संकेतातील एखादी चौकट निवडा, मग पूर्ण उत्तर बोला.',
  wrongLength: (expected, actual) => `या संकेतासाठी ${expected} अक्षरे हवीत. मी ${actual} ऐकली. काहीही भरले नाही.`,
  answerFailed: 'मला हे उत्तर भरता आले नाही. संकेतातील एखादी चौकट निवडा आणि पुन्हा प्रयत्न करा.',
  wordAllCorrect: (word, total) => `${word} भरले. सर्व ${total} अक्षरे बरोबर आहेत.`,
  wordSomeCorrect: (word, correct, total) => `${word} भरले. ${total} पैकी ${correct} अक्षरे बरोबर आहेत. गरज असल्यास पुन्हा प्रयत्न करा.`,
  status: (correct, total, wrong, empty) => `${total} पैकी ${correct} अक्षरे बरोबर, ${wrong} चूक, ${empty} रिकामी.`,
  solved: (time) => `प्रत्येक अक्षर बरोबर आहे. शब्दकोडे पूर्ण झाले! ${time}.`,
  checkResult: (correct, wrong, empty, open) => `${correct} बरोबर, ${wrong} चूक, आणि ${empty} रिकामी. अजून ${open} संकेत बाकी आहेत.`,
  modelReady: 'स्पीच मॉडेल तयार आहे. आता तुम्ही मायक्रोफोन वापरू शकता.',
  voiceUnsupported: 'या ब्राउझरमध्ये आवाजाने इनपुट देता येत नाही.',
  modelDownloading: 'स्पीच मॉडेल अजून डाउनलोड होत आहे. ते पूर्ण होईपर्यंत थांबा, मग माइक पुन्हा दाबून धरा.',
  modelNotReady: 'आवाजाने इनपुट अजून तयार नाही. आधी स्पीच मॉडेल डाउनलोड करा, मग प्रयत्न करा.',
  heardNothing: 'मला काहीच ऐकू आले नाही. योग्य मायक्रोफोन निवडला आहे आणि या साइटला त्याची परवानगी आहे का ते तपासा. मग माइक दाबून धरा आणि पूर्ण उत्तर स्पष्ट बोला.',
  micWorks: (text) => `मायक्रोफोन काम करत आहे. मी ऐकले: ${text}.`,
  speakLetterOnly: 'आधी एखादी चौकट निवडा, मग फक्त तिचे अक्षर बोला.',
  notUnderstoodCell: 'मला समजले नाही. संकेत ऐकण्यासाठी चौकटीचे नाव बोला.',
  notUnderstoodAnswer: 'मला समजले नाही. निवडलेल्या संकेताचे पूर्ण उत्तर बोला.',
  notUnderstoodHelp: 'मला समजले नाही. D तीन सारखी चौकट बोला, किंवा help बोला.',
  newPuzzleConfirm: 'खात्री करण्यासाठी आठ सेकंदांत new puzzle पुन्हा बोला.',
  newPuzzleReady: 'नवीन शब्दकोडे तयार आहे.',
  newPuzzleFailed: 'नवीन कोडे तयार करता आले नाही.',
  readRow: (row, items) => `ओळ ${row}. ${items}.`,
  readBoardRow: (row, items) => `ओळ ${row}: ${items}.`,
  noSuchClue: (number, dir) => `संकेत ${number} ${dir} अस्तित्वात नाही.`,
  selectionCleared: 'निवड काढून टाकली.',
  help: [
    'एखादी चौकट निवडून तिचा संकेत ऐका, किंवा माइक दाबून धरा आणि D तीन सारखी चौकट बोला, मग सोडा.',
    'संकेतातील चौकट निवडल्यावर माइक दाबून धरा, पूर्ण उत्तर बोला आणि सोडा.',
    'निवडलेल्या चौकटीसाठी तुम्ही एक अक्षरही बोलू शकता. भरलेली अक्षरे दिसत राहतात आणि बोलून सांगितली जातात.',
    'check, repeat, deselect किंवा new puzzle बोला.',
    'बोलण्याची भाषा बदलण्यासाठी Hindi, Marathi किंवा English बोला.',
  ].join(' '),
  whereNone: 'कोणतीही चौकट निवडलेली नाही.',
  whereBlocked: 'बंद चौकट.',
  whereCell: (row, col) => `ओळ ${row}, स्तंभ ${col}.`,
  whereSlot: (number, dir, pos, len) => `${number} ${dir}, ${len} पैकी अक्षर ${pos}.`,
  languageChanged: 'आता बोलण्याची भाषा मराठी आहे.',
  scaleSaved: 'स्क्रीन स्केल जतन केले. शंभर मिलिमीटरची पट्टी खऱ्या पट्टीशी जुळवून पाहा.',
  alignTest: 'संरेखन चाचणी. सर्व चौकटी हिरव्या चमकायला हव्यात.',
  testVoice: 'आवाज तयार आहे. संकेत ऐकण्यासाठी एखादी चौकट निवडा.',
  seedInvalid: 'शून्य किंवा त्याहून मोठी पूर्ण संख्या टाका, किंवा यादृच्छिक कोड्यासाठी रिकामे ठेवा.',
  seedGenerated: (seed) => `सीड ${seed} पासून कोडे तयार केले.`,
  seedFailed: 'मागितलेले कोडे तयार करता आले नाही.',
  fullscreenFailed: 'फुलस्क्रीन उपलब्ध नाही. बोर्ड त्याच्या जतन केलेल्या आकारातच राहील.',
  micError: {
    'not-allowed': 'या साइटसाठी मायक्रोफोन बंद आहे. Chrome च्या साइट सेटिंगमध्ये मायक्रोफोनला परवानगी द्या, मग पेज पुन्हा उघडा.',
    'no-speech': 'कोणताही आवाज आला नाही. मायक्रोफोनची परवानगी आणि ओळखीची भाषा तपासा, मग पूर्ण उत्तर स्पष्ट बोला.',
    network: 'आवाज ओळखण्यासाठी इंटरनेट हवे. कनेक्शन तपासा आणि पुन्हा प्रयत्न करा.',
    'audio-capture': 'मायक्रोफोन सापडला नाही. मायक्रोफोन जोडा आणि पुन्हा प्रयत्न करा.',
    'language-not-supported': 'ओळखीची ही भाषा उपलब्ध नाही. सेटअपमध्ये दुसरी भाषा निवडा.',
    other: 'आवाज ओळखणे थांबले. माइक बटण दाबून धरा आणि पुन्हा प्रयत्न करा.',
  },
};

const MESSAGES = { en: EN, hi: HI, mr: MR };

/* t('clueIntro', 4, 'across', 3, '...') */
export function t(lang, key, ...args) {
  const table = MESSAGES[normalizeLang(lang)];
  const value = key in table ? table[key] : EN[key];
  return typeof value === 'function' ? value(...args) : value;
}

export function micErrorText(lang, error) {
  if (!error || error === 'aborted') return '';
  const code = error === 'service-not-allowed' ? 'not-allowed' : error;
  const table = MESSAGES[normalizeLang(lang)].micError;
  return table[code] || table.other;
}

/* Spoken request to change the output language: "change language to Hindi",
   "Hindi", "speak Marathi", "हिंदी", "मराठी में बोलो", "English please". */
export function detectLanguageRequest(text) {
  const s = String(text || '').toLowerCase();
  if (!s.trim()) return null;
  if (/\bhindi\b/.test(s) || /हिंदी|हिन्दी/.test(s)) return 'hi';
  if (/\bmarathi\b/.test(s) || /मराठी/.test(s)) return 'mr';
  if (/\benglish\b/.test(s) || /इंग्लिश|इंग्रजी|अंग्रेज़ी|अंग्रेजी/.test(s)) return 'en';
  return null;
}
