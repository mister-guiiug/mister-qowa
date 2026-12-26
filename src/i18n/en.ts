/** Dictionnaire ANGLAIS — la parité des clés avec fr.ts est imposée par le typage. */
import type { Msg } from './types';
import type { Key } from './fr';

const s = (n: number) => (Number(n) === 1 ? '' : 's');

const enOrdinal = (n: number) => {
  const suf = ['th', 'st', 'nd', 'rd'];
  const k = n % 100;
  return `${n}${suf[(k - 20) % 10] || suf[k] || suf[0]}`;
};

export const en = {
  // common
  'common.home': 'Home',
  'common.back': 'Back',
  'common.cancel': 'Cancel',
  'common.confirm': 'Confirm',
  'common.reload': 'Reload',
  'common.toHome': 'Back to home',
  'common.notFound': 'Game not found',
  'common.sessionGone': 'This game no longer exists or has been closed.',
  'common.connecting': 'Connecting…',
  'common.pts': v => `${v.n} pts`,
  'common.questionN': v => `Question ${v.n}/${v.total}`,
  'common.ordinal': v => enOrdinal(Number(v.n)),

  // home
  'home.subtitle':
    'Real-time interactive quizzes. Answer fast, climb the leaderboard.',
  'home.resume': 'Resume game',
  'home.quit': 'Leave this game',
  'home.closeTitle': 'Close the game?',
  'home.closeMsg': 'You are the host: it will end for every player.',
  'home.closeConfirm': 'Close the game',
  'home.host': 'Host a quiz',
  'home.join': 'Join a game',
  'home.solo': 'Play solo',
  'home.myGames': 'My games',
  'home.myAccount': 'My account',
  'home.loading': 'Loading…',

  // player profile (local)
  'profile.summary': v =>
    `${v.games} game${s(Number(v.games))} · ${v.points} pts`,
  'profile.badge.firstGame': 'First game',
  'profile.badge.podium': 'Podium',
  'profile.badge.win': 'Win',
  'profile.badge.veteran': 'Veteran',

  // text import + score sharing
  'create.textImportAria': 'Import from text',
  'textImport.title': 'Import from text',
  'textImport.help':
    'One question per line, fields separated by “;”:\n• Multiple choice: Prompt ; *Correct ; Wrong ; Wrong\n• True/False: Prompt ; V (or F)\n• Free text: Prompt ; =accepted answer\n• Poll: Prompt ; Option A ; Option B',
  'textImport.titlePlaceholder': 'Quiz title',
  'textImport.placeholder':
    'Capital of France ; *Paris ; Lyon ; Marseille\nThe Earth is flat ; F\nLargest ocean ; =Pacific',
  'textImport.action': 'Import',
  'textImport.defaultTitle': 'Imported quiz',
  'play.shareScore': 'Share my score',
  'play.shareScoreText': v =>
    `I finished ${v.rank} with ${v.pts} points on Mister Qowa!`,
  'solo.bestStreak': v => `Best streak: ${v.n} 🔥`,
  'solo.shareText': v => `${v.score} points in solo on Mister Qowa!`,

  // footer
  'footer.source': 'Source code',
  'footer.support': 'Support',
  'footer.issues': 'Report a problem',
  'footer.reload': 'Reload',
  'footer.soundOn': 'Sound on',
  'footer.soundOff': 'Sound off',
  'footer.langAria': 'Language',

  // library / create
  'create.title': 'Quizzes',
  'create.importAria': 'Import a quiz',
  'create.aiAria': 'Generate a quiz with AI',
  'create.importShort': 'Import',
  'create.textImportShort': 'Text',
  'create.aiShort': 'AI',
  'create.new': 'New',
  'create.searchPlaceholder': 'Search a quiz…',
  'create.sortRecent': 'Recent',
  'create.sortAz': 'A→Z',
  'create.teamMode': 'Team mode',
  'create.teamsCountAria': 'Number of teams',
  'create.teamsOption': v => `${v.n} teams`,
  'create.eliminationMode': 'Elimination mode',
  'create.myQuizzes': 'My quizzes',
  'create.questionsCount': v => `${v.n} question${s(Number(v.n))}`,
  'create.launch': 'Start',
  'create.editAria': 'Edit',
  'create.duplicateAria': 'Duplicate',
  'create.copyTitle': v => `${v.title} (copy)`,
  'create.exportAria': 'Export',
  'create.deleteAria': 'Delete',
  'create.demoQuizzes': 'Demo quizzes',
  'backup.title': 'Save my quizzes online',
  'backup.titleOn': 'Quizzes saved online',
  'backup.intro':
    'Your quizzes are only on this device. An encrypted online copy lets you get them back elsewhere, with a code.',
  'backup.start': 'Save online',
  'backup.keepCode':
    'Write this code down somewhere else: without it nobody can get your quizzes back, not even us. Anyone who has it can read them. The copy follows your changes.',
  'backup.copy': 'Copy the code',
  'backup.copied': 'Code copied.',
  'backup.codeLabel': 'Recovery code',
  'backup.restore': 'Get quizzes back',
  'backup.restored': v =>
    Number(v.n) === 0
      ? 'You already had all these quizzes.'
      : `Quizzes recovered: ${v.n}.`,
  'backup.delete': 'Delete the online copy',
  'backup.deleteTitle': 'Delete the online copy?',
  'backup.deleteMsg':
    'The code will stop working. The quizzes stay on this device.',
  'create.copyToMineAria': 'Copy to my quizzes to edit',
  'create.creating': 'Creating game…',
  'create.deleteTitle': v => `Delete “${v.title}”?`,
  'create.deleteMsg': 'This action is permanent.',
  'create.duplicateExists': v => `“${v.title}” is already in your library.`,

  // quiz editor
  'editor.cancel': 'Cancel',
  'editor.titleNew': 'New quiz',
  'editor.titleEdit': 'Edit quiz',
  'editor.titlePlaceholder': 'Quiz title',
  'editor.descPlaceholder': 'Description (optional)',
  'editor.addQuestion': 'Add a question',
  'editor.save': 'Save quiz',

  // question editor
  'qe.typeMultipleChoice': 'Multiple choice',
  'qe.typeTrueFalse': 'True / False',
  'qe.typeFreeText': 'Free text',
  'qe.typePoll': 'Poll (no correct answer)',
  'qe.questionN': v => `Question ${v.n}`,
  'qe.moveUp': 'Move up',
  'qe.moveDown': 'Move down',
  'qe.removeQuestion': 'Remove question',
  'qe.typeAria': 'Question type',
  'qe.promptAria': v => `Question ${v.n} prompt`,
  'qe.promptPlaceholder': 'Question prompt',
  'qe.removeImage': 'Remove image',
  'qe.addImage': 'Add an image',
  'qe.uploading': 'Uploading…',
  'qe.mediaAltPlaceholder': 'Image description (screen readers)',
  'qe.mediaAltAria': v => `Image description for question ${v.n}`,
  'qe.mediaAltHint':
    'Describe the image without revealing the answer (read by blind players).',
  'qe.correctAnswerAria': 'Correct answer',
  'qe.answerN': v => `Answer ${v.n}`,
  'qe.removeOption': 'Remove option',
  'qe.addOption': 'Add an option',
  'qe.correctHint': 'Tick the green circle next to the correct answer.',
  'qe.true': 'True',
  'qe.false': 'False',
  'team.red': 'Red',
  'team.blue': 'Blue',
  'team.yellow': 'Yellow',
  'team.green': 'Green',
  'qe.acceptedAnswerN': v => `Accepted answer ${v.n}`,
  'qe.remove': 'Remove',
  'qe.addAcceptedAnswer': 'Another accepted answer',
  'qe.caseSensitive': 'Case sensitive',
  'qe.explanationPlaceholder': 'Answer explanation (optional)',
  'qe.explanationAria': v => `Explanation for question ${v.n}`,
  'qe.time': 'Time',
  'qe.points': 'Points',
  'qe.seconds': v => `${v.n}s`,

  // AI generation
  'ai.editParams': 'Edit settings',
  'ai.title': 'Generate with AI',
  'ai.subtitle':
    'Describe a topic (or paste a text). The AI proposes a quiz you can review and edit before saving.',
  'ai.topic': 'Topic',
  'ai.topicAria': 'Quiz topic',
  'ai.topicPlaceholder': 'E.g. Greek mythology, European capitals…',
  'ai.fromText': '…or from a text (optional)',
  'ai.sourceTextAria': 'Source text',
  'ai.sourceTextPlaceholder': 'Paste a lesson, an article, a summary here…',
  'ai.questions': 'Questions',
  'ai.questionsAria': 'Number of questions',
  'ai.difficulty': 'Difficulty',
  'ai.diffFacile': 'easy',
  'ai.diffMoyen': 'medium',
  'ai.diffDifficile': 'hard',
  'ai.language': 'Language',
  'ai.generate': 'Generate quiz',
  'ai.tryDemo': 'Try demo mode (no key)',
  'ai.generating': 'Generating…',
  'ai.previewSub': v =>
    `${v.n} question${s(Number(v.n))} — review then open in the editor.`,
  'ai.regenAria': v => `Regenerate question ${v.n}`,
  'ai.openEditor': 'Open in the editor',
  'ai.apiKey': 'Your API key',
  'ai.keyPlaceholder': v => `${v.provider} key`,
  'ai.apiKeyAria': 'API key',
  'ai.modelPlaceholder': v => `Model (default: ${v.model})`,
  'ai.model': 'Model',
  'ai.modelDefault': v => `${v.model} (default)`,
  'ai.modelManual': 'Other model…',
  'ai.modelAria': 'Model name',
  'ai.modelUsed': v =>
    `Model used: ${v.model}. The key stays in your browser (never sent to our servers) and goes straight to ${v.provider}.`,
  'ai.getKey': v => `Get a key — ${v.label}`,
  'ai.errNoTopic': 'Enter a topic or paste a source text.',
  'ai.errNoKey': 'Enter your API key below.',

  // join
  'join.title': 'Join a game',
  'join.pickTeam': v => `Pick your team, ${v.pseudo}:`,
  'join.pinLabel': 'PIN code',
  'join.pinAria': v => `PIN code, ${v.n} of ${v.total} digits`,
  'join.pseudoLabel': 'Your nickname',
  'join.pseudoPlaceholder': 'Alex',
  'join.avatarLabel': 'Your avatar',
  'join.avatarAria': v => `Avatar ${v.a}`,
  'join.submit': 'Enter the game',

  // player (Play)
  'play.kicked': 'You’ve been removed',
  'play.kickedMsg': 'The host removed you from this game.',
  'play.hostAway':
    'The host has left. The game will resume when they are back.',
  'play.closed': 'Game over',
  'play.closedMsg': 'The host closed the room.',
  'play.welcome': v => `Welcome ${v.pseudo}!`,
  'play.waiting': 'Waiting for the host to start…',
  'play.pauseBadge': '⏸ Paused',
  'play.eliminated': '💀 Eliminated',
  'play.eliminatedMsg': 'You stay as a spectator — good luck to the survivors!',
  'play.answerPlaceholder': 'Your answer…',
  'play.send': 'Send',
  'play.sent': 'Answer sent ✓ — wait for the result…',
  'play.voteThanks': 'Thanks for your vote 🗳️',
  'play.correct': 'Correct!',
  'play.wrong': 'Wrong!',
  'play.noAnswer': 'No answer',
  'play.zeroPt': '+0 pt',
  'play.awarded': v => `+${v.n} pts`,
  'play.results': 'Results…',
  'play.expectedAnswer': v => `Expected answer: “${v.answer}”`,
  'play.rankLine': v => `You’re ${v.rank} · ${v.pts} pts`,
  'play.podiumRank': v => `You finish ${v.rank}! 🎉`,
  'play.quit': 'Leave',

  // host (Host)
  'host.connecting': 'Connecting to the game…',
  'host.quizLostTitle': 'Quiz unavailable on this device',
  'host.quizLostBody':
    'The hosted quiz isn’t in this device’s library (storage cleared, or a different browser). Close the room to release the PIN.',
  'host.closeRoom': 'Close the room',
  'host.linkCopied': 'Link copied!',
  'host.shareUnavailable': 'Sharing unavailable',
  'host.inviteText': 'Join my quiz game!',
  'host.resultTitle': 'Mister Qowa results',
  'host.playersConnected': v => `${v.n} player${s(Number(v.n))} connected`,
  'host.kickAria': v => `Remove ${v.pseudo}`,
  'host.playersPanel': v => `Players (${v.n}) and join code`,
  'host.kickTitle': v => `Remove ${v.pseudo}?`,
  'host.kickMsg':
    'Their score is erased and they cannot come back to this game.',
  'host.kickConfirm': 'Remove',
  'host.invite': 'Invite',
  'host.projectScreen': 'Projected screen',
  'host.screenBlocked':
    'Window blocked: allow pop-ups for this site, then try again.',
  'screen.joinAt': 'Join the game at',
  'screen.notHost':
    'Open this screen from the host’s device, with the “Projected screen” button.',
  'screen.fullscreen': 'Full screen',
  'host.start': 'Start the game',
  'host.pause': 'Pause',
  'host.resume': 'Resume',
  'host.replay': 'Replay',
  'host.skip': 'Skip',
  'host.closeNow': 'Close now',
  'host.answered': v => `${v.count}/${v.total} answered`,
  'host.inPlaySuffix': v => ` · 💀 ${v.n} left`,
  'host.leaderboardTitle': 'Leaderboard',
  'leaderboard.empty': 'Nobody yet…',
  'leaderboard.eliminated': 'Eliminated',
  'host.survivorsLine': v => `💀 ${v.n} player${s(Number(v.n))} still in`,
  'host.freeAnswers': 'Players’ answers',
  'host.accept': 'Accept',
  'host.acceptAria': v => `Accept “${v.answer}”`,
  'host.nextQuestion': 'Next question',
  'host.endPodium': 'Finish & podium',
  'host.podiumTitle': 'Podium 🎉',
  'host.replayWithSame': 'Replay with the same players',
  'host.shareResult': 'Share the result',
  'host.newGame': 'New game',

  // solo
  'solo.changeQuiz': 'Change quiz',
  'solo.title': 'Play solo',
  'solo.play': 'Play',
  'solo.finished': 'Done! 🎉',
  'solo.replay': 'Replay',
  'solo.otherQuiz': 'Another quiz',
  'solo.answerPlaceholder': 'Your answer…',
  'solo.answerAria': 'Your answer',
  'solo.validate': 'Submit',
  'solo.voteRecorded': 'Vote recorded 🗳️',
  'solo.timeUp': 'Time’s up!',
  'solo.correct': 'Correct!',
  'solo.wrong': 'Wrong!',
  'solo.next': 'Next',
  'solo.seeScore': 'See score',
  'solo.secondsShort': v => `${v.n}s`,

  // history
  'history.title': 'My games',
  'history.loading': 'Loading history…',
  'history.empty':
    'No finished game yet. Start a quiz and finish it to see it here!',
  'history.byQuiz': 'By quiz',
  'history.aggLine': v =>
    `${v.games} game${s(Number(v.games))} · avg. ${v.avg} · best ${v.best}`,
  'history.gameSub': v =>
    `${v.date} · ${v.players} player${s(Number(v.players))}`,
  'history.winnerLine': v => `${v.pseudo} · ${v.pts} pts`,
  'history.hardest': v => `Hardest: “${v.prompt}” — ${v.pct}% correct`,

  // my account (sign out + deletion)
  'account.title': 'My account',
  'account.guestTitle': 'Guest account',
  'account.guestBody':
    'Mister Qowa asks for no email and no password: an anonymous guest account is created for you on your first game. It is what ties the games you host to you.',
  'account.uidLabel': 'Identifier',
  'account.uidPending': 'No account yet.',
  'account.botTitle': 'Bot protection',
  'account.botBody':
    'When the app connects to the game server, reCAPTCHA checks that you are not a bot. To do so, Google receives technical data about your device and browser, including your IP address.',
  'account.botPrivacy': 'Google privacy policy',
  'account.botTerms': 'Google terms',
  'account.signOutTitle': 'Sign out',
  'account.signOutBody':
    'A guest account cannot be found again: with no email and no password, nothing lets you return to it. On your next game a new guest account is created, and this one’s history becomes permanently unreadable — without being erased. To erase it, use the deletion below.',
  'account.signOut': 'Sign out',
  'account.signOutConfirm': 'Sign out of this guest account?',
  'account.signOutDone':
    'Signed out. A new guest account will be created on your next game.',
  'account.dangerTitle': 'Danger zone',
  'account.deleteTitle': 'Delete my account',
  'account.deleteBody': 'The following is erased, with no way back:',
  'account.deleteItemResults':
    'the games you hosted, along with the player nicknames and scores they contain;',
  'account.deleteItemQuizzes': 'the quizzes you own;',
  'account.deleteItemLocal':
    'what this device keeps — quiz library, profile, AI API key (your chosen language is kept);',
  'account.deleteItemAccount': 'the guest account itself.',
  'account.deleteLimit':
    'What does not go: if you played in someone else’s game, your nickname and score are part of THEIR archived game. It belongs to them and only they can erase it — erasing it on their behalf would also take the other players’ ranking with it.',
  'account.typeToConfirm': 'To confirm, type “{word}” below.',
  'account.confirmWord': 'DELETE',
  'account.delete': 'Delete permanently',
  'account.deleting': 'Deleting…',
  'account.deleteDone':
    'Account deleted. Everything that belonged to you has been erased.',
  'account.deleteDoneNoAccount':
    'Your data has been erased. Firebase refuses to remove the identifier itself without a recent sign-in, and a guest account has no way to sign in again: an empty identifier remains, with no data attached to it. Sign out to start on a fresh account.',

  // reactions / misc components
  'reactions.sendAria': v => `Send reaction ${v.emoji}`,
  'countdown.aria': v => `${v.n} seconds left`,
  'countdown.ready': 'Ready?',
  'connection.offline': 'Offline — reconnecting…',
  'guard.offline': 'Unavailable offline — this needs a connection.',
  'pin.label': 'PIN code',
  'install.prompt': 'Install Mister Qowa on your device?',
  'install.action': 'Install',

  // errors
  'err.generic': 'Something went wrong.',
  'err.crashTitle': 'Oops…',
  'err.crashBody': 'Something went wrong. Reload the app to recover.',
  'err.configTitle': 'Service unavailable',
  'err.appCheckMissing':
    'Bot protection (App Check) isn’t configured for this deployment. Contact the organizer.',
  'err.accountDeleteFailed':
    'The deletion could not complete. Try again; if it persists, report it from the footer.',
  'err.signOutFailed': 'Sign-out failed — try again.',
  'err.pinAllocFailed': 'Could not allocate a PIN.',
  'err.noMoreQuestions': 'No more questions.',
  'err.pinInvalid': 'Invalid PIN.',
  'err.gameStarted': 'The game has already started.',
  'err.gameOver': 'This game is over.',
  'err.pseudoTaken': 'That nickname is taken, pick another one.',
  'err.youAreBanned': 'You’ve been removed from this game.',
  'err.gameFull': 'Game full.',
  'err.backupCode': 'This code is incomplete or contains a mistake.',
  'err.backupNotFound': 'No backup for this code.',
  'err.backupUnreadable': 'This backup cannot be read.',
  'err.backupTooBig':
    'Too many quizzes for an online backup. Export them as files.',
  'err.pickImage': 'Choose an image.',
  'err.imageTooHeavy': 'Image too heavy even compressed (max 3 MB).',
  'err.fileUnreadable': 'Unreadable file (invalid JSON).',
  'err.notAQuiz': 'This file is not a valid quiz.',
  'err.aiNoKey': 'Enter your API key first.',
  'err.aiUnreadable': 'Unreadable AI response (no JSON found).',
  'err.aiNoContent': v => `${v.provider} returned no content.`,
  'err.aiKeyRejected': v =>
    `${v.provider} key rejected (check it’s valid and active).`,
  'err.aiQuota': v => `${v.provider} quota exceeded — try again later.`,
  'err.aiStatus': v =>
    `${v.provider} responded ${v.status}${v.detail ? `: ${v.detail}` : ''}.`,
  'err.aiTimeout': 'Generation timed out — try again.',
  'err.aiNetwork': 'Could not reach the provider (network or CORS).',
  'err.aiBadFormat': 'The AI produced a malformed quiz — try again.',
  'err.aiRegenFailed': 'Regeneration failed — try again.',
  'err.aiInvalidQuiz': 'Generated quiz is invalid — try again.',
  'err.vTitle': 'Give the quiz a title.',
  'err.vAtLeastOneQuestion': 'Add at least one question.',
  'err.vEmptyPrompt': v => `Q${v.n}: the prompt is empty.`,
  'err.vFillTwoOptions': v =>
    `Q${v.n}: fill at least 2 answers (some are empty).`,
  'err.vAtLeastTwoOptions': v => `Q${v.n}: at least 2 answers are required.`,
  'err.vDuplicateOptions': v => `Q${v.n}: two answers are identical.`,
  'err.vDuplicateOptionIds': v => `Q${v.n}: duplicate answer ids.`,
  'err.vSelectCorrect': v => `Q${v.n}: select the correct answer.`,
  'err.vAtLeastOneAccepted': v => `Q${v.n}: add at least one accepted answer.`,
} satisfies Record<Key, Msg>;
