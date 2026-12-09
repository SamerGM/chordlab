// UI language: English / Arabic. Keys are the English strings, so any missing translation falls back to English.
// The app root is keyed on the language, so changing it re-renders everything with the new strings and direction.
import { useSettings } from './store'

export type Lang = 'en' | 'ar'

const AR: Record<string, string> = {
  // navigation
  Library: 'المكتبة', Sheets: 'الأوراق', Live: 'مباشر', Tuner: 'الدوزان', Trainer: 'التدريب', Setlists: 'القوائم', Settings: 'الإعدادات', 'Press back again to close': 'اضغط رجوع مرة أخرى للإغلاق', 'Tap tempo': 'النقر على الإيقاع', 'Search and pick the video': 'ابحث واختر الفيديو', 'Search and pick the track': 'ابحث واختر المقطع', 'Paste a link or search a song': 'الصق رابطاً أو ابحث عن أغنية', 'Paste': 'لصق', 'Off: you choose for each new song': 'عند الإيقاف: تختار لكل أغنية جديدة', 'No word': 'لا توجد كلمة', 'Has a chord': 'عليها كورد', 'Switch to the Pro level (★★★★) to move this chord.': 'انتقل إلى مستوى المحترف (★★★★) لتحريك هذا الكورد.', 'Chords are locked in place. Tap a chord to unlock it, move it or change it.': 'الكوردات مثبّتة في مكانها. انقر على كورد لفتحه أو تحريكه أو تغييره.', 'Lock all': 'تثبيت الكل', 'on': 'على', 'Locked in place': 'مثبّت في مكانه', 'Unlock to move this chord or change it.': 'افتح القفل لتحريك هذا الكورد أو تغييره.', 'Unlock': 'فتح', 'Move to another word': 'نقله إلى كلمة أخرى', 'Change the chord': 'تغيير الكورد', 'Lock it again': 'تثبيته مرة أخرى', 'Changes every repeat of this chorus': 'يتغيّر في كل تكرار لهذا القرار', 'Edited': 'معدّل', Save: 'حفظ', 'repeat': 'تكرار', 'sections': 'أجزاء', 'Confirm the lyrics': "تأكيد الكلمات", 'Looking for the lyrics…': "جارٍ البحث عن الكلمات…", 'No lyrics found': "لم يتم العثور على كلمات", 'Add them yourself, or skip and play with the chords.': "أضفها بنفسك، أو تخطَّ واعزف بالكوردات فقط.", 'Best match': "أفضل تطابق", 'Your choice': "اختيارك", 'Show all': "عرض الكل", 'lines': "سطر", 'Other sources found': "مصادر أخرى", 'Or add them yourself': "أو أضفها بنفسك", 'Paste lyrics': "لصق الكلمات", 'From anything you copied': "من أي نص نسخته", 'Import a file': "استيراد ملف", 'Text or Word file on your phone': "ملف نصي أو Word على هاتفك", 'Search a website': "البحث في موقع", 'Confirm lyrics': "تأكيد الكلمات", 'Opens inside Chord Lab. Select the lyrics, tap Copy, then tap \'Use the copied lyrics\'.': "يفتح داخل Chord Lab. حدّد الكلمات واضغط نسخ، ثم اضغط \"استخدام الكلمات المنسوخة\".", 'Skip the lyrics?': "تخطي الكلمات؟", 'The song opens with the chords only. You can add lyrics any time from the song menu.': "تفتح الأغنية بالكوردات فقط. يمكنك إضافة الكلمات في أي وقت من قائمة الأغنية.", 'Show the video': 'إظهار الفيديو', 'Show the video?': 'إظهار الفيديو؟', 'The video takes space at the top of the song screen, so the chords and buttons get smaller. It also needs internet.': 'الفيديو يأخذ مساحة أعلى شاشة الأغنية، فتصبح الكوردات والأزرار أصغر. ويحتاج أيضاً إلى إنترنت.', 'Show video': 'إظهار الفيديو', 'Confirm': 'تأكيد', 'Turn off lyrics?': 'إيقاف الكلمات؟', 'The chords and the lyrics will not be linked together, so you will see the chords only. You can still add lyrics later.': 'لن يتم ربط الكوردات بالكلمات، وستظهر الكوردات فقط. يمكنك إضافة الكلمات لاحقاً.', 'Separate the vocals and the music?': 'فصل الصوت عن الموسيقى؟', 'You will get two tracks, Music only and Vocals only, each with its own volume control. Enabling this option will take a little longer, maybe up to about 3 more minutes.': 'ستحصل على مسارين: موسيقى فقط وصوت فقط، ولكل منهما تحكم مستقل بمستوى الصوت. تفعيل هذا الخيار سيستغرق وقتاً أطول قليلاً، ربما حتى 3 دقائق إضافية تقريباً.', 'Separate vocals and music': 'فصل الصوت عن الموسيقى', 'Music only and Vocals only tracks for practice · up to ~3 min extra': 'مسار موسيقى فقط ومسار صوت فقط للتمرين · حتى 3 دقائق إضافية', 'Split vocals and music?': 'فصل الصوت عن الموسيقى؟', 'Getting the song will take longer, up to about 3 more minutes. The first time also downloads the splitter (about 30 MB).': 'سيستغرق تجهيز الأغنية وقتاً أطول، حتى 3 دقائق إضافية تقريباً. في المرة الأولى يتم أيضاً تنزيل أداة الفصل (حوالي 30 ميجابايت).', 'Split vocals and music': 'فصل الصوت عن الموسيقى', 'Music only / Vocals only with faders · takes up to ~3 min longer': 'موسيقى فقط / صوت فقط مع التحكم بالمستوى · يستغرق حتى 3 دقائق إضافية', 'Plays the YouTube video in sync with the chords (needs internet)': 'يعرض فيديو YouTube متزامناً مع الكوردات (يحتاج إنترنت)', 'Your link': 'الرابط', 'Tap it to get the chords': 'انقر عليه للحصول على الكوردات', 'Searching YouTube and SoundCloud…': 'جارٍ البحث في YouTube و SoundCloud…', 'All': 'الكل', 'Links from Bandcamp, Google Drive, Dropbox or any audio file work too. Spotify, Anghami and Apple Music are protected, so find the song on YouTube instead.': 'روابط Bandcamp و Google Drive و Dropbox وأي ملف صوتي تعمل أيضاً. Spotify وأنغامي و Apple Music محمية، لذا ابحث عن الأغنية على YouTube.', 'tap to adjust': 'انقر للتعديل', 'tap the beat': 'انقر مع الإيقاع', 'Tap the circle 4 times to set the tempo · hold it to type a number': 'انقر على الدائرة 4 مرات لضبط السرعة · اضغط مطولاً لكتابة رقم',
  ChordLab: 'ChordLab',
  // library
  'Paste a YouTube, SoundCloud, Google Drive or Dropbox link…': 'الصق رابط يوتيوب أو ساوند كلاود أو Google Drive أو Dropbox…',
  'Import link': 'استيراد الرابط', or: 'أو', 'Upload files': 'رفع ملفات',
  'Drop audio/video files here. On a phone, "Upload files" also reaches iCloud Drive / Google Drive via the system picker.':
    'اسحب ملفات الصوت أو الفيديو إلى هنا. على الهاتف، زر "رفع ملفات" يفتح أيضاً iCloud Drive و Google Drive.',
  'Search title or artist': 'ابحث بالعنوان أو الفنان', 'All tags': 'كل الوسوم', songs: 'أغنية', ready: 'جاهز',
  'No songs yet — import a link or upload a file.': 'لا توجد أغانٍ بعد — استورد رابطاً أو ارفع ملفاً.',
  Tags: 'الوسوم', Delete: 'حذف', error: 'خطأ', 'Tags (comma separated)': 'الوسوم (افصل بفاصلة)',
  // song page
  'Loading…': 'جارٍ التحميل…', 'Analyzing…': 'جارٍ التحليل…', Key: 'المقام', BPM: 'نبضة/دقيقة', tuning: 'الضبط',
  'stems/lyrics processing…': 'جارٍ فصل المسارات والكلمات…', 'offline copy': 'نسخة دون اتصال',
  'Original analysis': 'التحليل الأصلي', 'Edit v': 'تعديل ', '📄 Chord sheet': '📄 ورقة الكوردات', '📝 My lyrics + chords': '📝 كلماتي + الكوردات',
  'Lyrics with chords over the words — editable, exportable': 'الكلمات مع الكوردات فوقها — قابلة للتعديل والتصدير',
  'Paste or import your own lyrics; the detected chords are placed on your words': 'الصق أو استورد كلماتك؛ وتوضع الكوردات المكتشفة على كلماتك',
  Speed: 'السرعة', Transpose: 'تغيير الطبقة', audio: 'الصوت', Capo: 'كابو', Level: 'المستوى', Click: 'المترونوم', 'Count-in': 'عدّ تمهيدي',
  'Shift the audio pitch together with the chords': 'غيّر طبقة الصوت مع الكوردات', off: 'إيقاف', '1 bar': 'مازورة', '2 bars': 'مازورتان',
  none: 'بدون', '🎬 Video': '🎬 الفيديو', Loop: 'تكرار', 'Use stems': 'استخدم المسارات', 'Separate stems': 'افصل المسارات',
  'Stem set': 'مجموعة المسارات', 'Basic stems': 'مسارات أساسية', 'Advanced stems': 'مسارات متقدمة', '+ Advanced stems': '+ مسارات متقدمة',
  'Retry advanced stems': 'أعد المحاولة', 'Advanced stems running…': 'جارٍ فصل المسارات المتقدمة…', 'Separating stems…': 'جارٍ فصل المسارات…',
  'No stems yet': 'لا توجد مسارات بعد', Stems: 'المسارات',
  'Lead vs backing vocals, lead vs rhythm guitar, piano (takes a few minutes)': 'الصوت الرئيسي مقابل الكورال، الجيتار المنفرد مقابل الإيقاعي، البيانو (يستغرق بضع دقائق)',
  Advanced: 'متقدم', Intermediate: 'متوسط', Beginner: 'مبتدئ', Play: 'عزف', Chords: 'الكوردات', Lyrics: 'الكلمات', Harmony: 'الهارموني',
  Shapes: 'الأشكال', Tab: 'التاب', Export: 'تصدير',
  '✎ Edit chords': '✎ تعديل الكوردات', 'Save as new version': 'احفظ كنسخة جديدة', 'Saving…': 'جارٍ الحفظ…', Undo: 'تراجع', Discard: 'تجاهل',
  'Click a beat to edit · edits are versioned, the original is kept': 'اضغط على نبضة للتعديل · كل حفظ نسخة جديدة والأصل محفوظ',
  'Chords on video': 'الكوردات على الفيديو', 'Local copy · synced to the player': 'نسخة محلية · متزامنة مع المشغّل',
  'YouTube embed (muted) · synced to the player': 'فيديو يوتيوب (صامت) · متزامن مع المشغّل',
  // play-along / grid / editor
  Now: 'الآن', Next: 'التالي', then: 'ثم', in: 'بعد', 'No beat grid available.': 'لا توجد شبكة إيقاع.',
  'Edit chord': 'تعديل الكورد', confidence: 'الثقة', 'Model suggestions:': 'اقتراحات النموذج:', Apply: 'تطبيق', all: 'كل',
  identical: 'المتطابقة', 'Split at beat': 'قسّم عند النبضة', 'Merge with next': 'ادمج مع التالي', 'Set N.C.': 'بدون كورد',
  'Split this chord at the selected beat': 'قسّم هذا الكورد عند النبضة المحددة', 'e.g. Cmaj7/E': 'مثال: Cmaj7/E',
  // lyrics / harmony
  Language: 'اللغة', 'Harmony analysis not available.': 'تحليل الهارموني غير متاح.', 'Modulations': 'التحويلات',
  'Repeated progressions': 'التتابعات المتكررة', alt: 'بدائل',
  "Roman numerals are relative to the key, so they don't change when you transpose.": 'الأرقام الرومانية نسبية للمقام، فلا تتغير عند تغيير الطبقة.',
  Time: 'الوقت', Chord: 'الكورد', Roman: 'روماني', Function: 'الوظيفة', Note: 'ملاحظة', 'Scale to improvise': 'سلّم للارتجال', diatonic: 'من السلّم',
  'Lyrics are transcribed after stem separation. Not available yet.': 'تُستخرج الكلمات بعد فصل المسارات. غير متاحة بعد.',
  // tab / shapes / export
  Source: 'المصدر', 'Full mix': 'المزيج الكامل', 'Accompaniment stem': 'مسار المرافقة', 'Bass stem': 'مسار الباص', 'Lead line only': 'اللحن الرئيسي فقط',
  MusicXML: 'MusicXML', 'Notes MIDI': 'MIDI النوتات', 'No notes in range.': 'لا توجد نوتات في هذا المقطع.',
  'Best capo': 'أفضل كابو', Alternative: 'بديل', 'No capo': 'بدون كابو', difficulty: 'الصعوبة', 'unique chords': 'كورد مختلف',
  'Click a diagram for the next voicing.': 'اضغط على الشكل لرؤية التوزيع التالي.',
  'PDF chord sheet': 'ورقة كوردات PDF', 'Bars/line': 'مازورات/سطر', Diagrams: 'الأشكال', 'Download PDF': 'تنزيل PDF',
  'MIDI · MusicXML · text': 'MIDI · MusicXML · نص', 'Chords MIDI': 'MIDI الكوردات', 'Full-audio MIDI (all notes)': 'MIDI كامل (كل النوتات)',
  'MusicXML (lead line)': 'MusicXML (اللحن)', 'Text chart': 'جدول نصي', 'Analysis JSON': 'ملف التحليل JSON', 'Audio / stems': 'الصوت / المسارات',
  Format: 'الصيغة', 'Export current mix': 'صدّر المزيج الحالي', 'Instrumental (no vocals)': 'موسيقى فقط (بدون غناء)', mp3: 'mp3', wav: 'wav',
  // sheets
  '+ New sheet': '+ ورقة جديدة', 'Import lyrics / sheet': 'استيراد كلمات / ورقة', 'Search sheets': 'ابحث في الأوراق', sheets: 'ورقة',
  'saved on this device': 'محفوظة على هذا الجهاز', 'synced to your server when online': 'وتتزامن مع الخادم عند الاتصال',
  Import: 'استيراد', 'Open text file…': 'فتح ملف نصي…',
  'or paste below: plain lyrics, ChordPro (': 'أو الصق بالأسفل: كلمات فقط، أو ChordPro (',
  '), or "chords line above lyrics line". Arabic works.': '), أو "سطر كوردات فوق سطر كلمات". العربية مدعومة.',
  'Chords from': 'الكوردات من', '— none: I\'ll add chords myself —': '— بدون: سأضيف الكوردات بنفسي —',
  "Put the song's chords on my lyrics": 'ضع كوردات الأغنية على كلماتي', 'Placing chords…': 'جارٍ وضع الكوردات…', 'Create sheet': 'إنشاء الورقة', Cancel: 'إلغاء',
  'chords from audio': 'كوردات من الصوت',
  'No chord sheets yet. Create one, import lyrics, or open an analysed song and tap "Chord sheet".': 'لا توجد أوراق بعد. أنشئ واحدة، أو استورد كلمات، أو افتح أغنية محللة واضغط "ورقة الكوردات".',
  'Your words and line breaks are kept exactly. The app matches them to the sung words it heard, then puts each detected chord on the word it lands on. Section lines like [Chorus] or [العدد] are kept.':
    'تبقى كلماتك وأسطرك كما هي. يطابق التطبيق كلماتك مع الكلمات المغنّاة، ثم يضع كل كورد على الكلمة التي يقع عليها. عناوين المقاطع مثل [القرار] أو [العدد] تبقى كما هي.',
  'Pick an analysed song to place its detected chords automatically, or create the sheet and tap words to add chords.':
    'اختر أغنية محللة لوضع كورداتها تلقائياً، أو أنشئ الورقة واضغط على الكلمات لإضافة الكوردات.',
  'Sheet not found.': 'الورقة غير موجودة.', 'Back to sheets': 'العودة إلى الأوراق', 'PDF (A4)': 'PDF (A4)', 'Image (PNG)': 'صورة (PNG)', 'ChordPro text': 'نص ChordPro',
  'Save key': 'احفظ المقام', 'Rewrite the sheet in this key': 'أعد كتابة الورقة بهذا المقام', Simple: 'سهل', Medium: 'متوسط', Hard: 'صعب',
  'Chord diagrams': 'أشكال الكوردات', 'Dark / light': 'داكن / فاتح', Edit: 'تعديل', 'Edit as text (ChordPro)': 'تعديل كنص (ChordPro)',
  'Tap a word to add or change its chord.': 'اضغط على كلمة لإضافة أو تغيير الكورد.', Title: 'العنوان', Artist: 'الفنان',
  'e.g. C  or  C Gm7': 'مثال: C أو C Gm7', 'Set →': 'تعيين ←', Clear: 'مسح', auto: 'تلقائي',
  'Chords placed by estimate (no lyrics transcription available yet). Check them: tap ✎ and any word to move a chord.':
    'وُضعت الكوردات تقديرياً (لا يوجد تفريغ للكلمات بعد). راجعها: اضغط ✎ ثم أي كلمة لتحريك الكورد.',
  'Chords placed from the audio:': 'وُضعت الكوردات من الصوت:', 'of your words matched the sung lyrics. Tap ✎ and any word to fix a chord.': 'من كلماتك طابقت الكلمات المغنّاة. اضغط ✎ ثم أي كلمة لتصحيح الكورد.',
  // tools
  'Live chord detection': 'اكتشاف الكوردات مباشرة', '🎤 Start listening': '🎤 ابدأ الاستماع', Stop: 'إيقاف', match: 'تطابق', bass: 'الباص',
  'Runs entirely in your browser from the microphone. Play or hold a chord; works best with guitar/piano near the mic.': 'يعمل بالكامل على جهازك عبر الميكروفون. اعزف كورداً؛ يعمل أفضل مع جيتار أو بيانو قريب من الميكروفون.',
  'MIDI keyboard / device': 'كيبورد / جهاز MIDI', 'Connect MIDI': 'اتصال MIDI', 'Output (song chords play here)': 'المخرج (تُعزف كوردات الأغنية هنا)',
  Instrument: 'الآلة', Tuning: 'الدوزان', Hz: 'هرتز', 'One string': 'وتر واحد', 'Strum all (polyphonic)': 'كل الأوتار معاً', '🎤 Start': '🎤 ابدأ',
  'play a single string': 'اعزف وتراً واحداً', cents: 'سنت', 'not heard': 'غير مسموع', 'Strum all open strings and let them ring.': 'اعزف كل الأوتار المفتوحة واتركها ترن.',
  'Chord trainer — one-minute changes': 'مدرّب الكوردات — تبديلات الدقيقة الواحدة', 'Chord A': 'الكورد أ', 'Chord B': 'الكورد ب', 'Click BPM': 'سرعة المترونوم',
  Seconds: 'الثواني', 'Count changes with the mic': 'عدّ التبديلات بالميكروفون', 'From a song': 'من أغنية', 'pick song (hardest change)': 'اختر أغنية (أصعب تبديل)',
  changes: 'تبديلات', 'tap the button or press Space each change': 'اضغط الزر أو المسافة عند كل تبديل', heard: 'المسموع', Start: 'ابدأ', '+1 change': '+1 تبديل',
  'Personal best for this pair:': 'أفضل نتيجة لهذا الزوج:', When: 'الوقت', Pair: 'الزوج', Changes: 'التبديلات', Mic: 'ميكروفون',
  // setlists
  'New setlist name': 'اسم القائمة الجديدة', Add: 'إضافة', 'Notes (venue, band, reminders…)': 'ملاحظات (المكان، الفرقة، تذكيرات…)', min: 'دقيقة',
  transpose: 'الطبقة', capo: 'كابو', '+ Add song…': '+ أضف أغنية…', 'Delete setlist?': 'حذف القائمة؟',
  // settings
  'Server address': 'عنوان الخادم', 'Access token': 'رمز الدخول', 'CHORDLAB_TOKEN from your server .env': 'CHORDLAB_TOKEN من ملف ‎.env على الخادم',
  'Custom tuning (low → high)': 'دوزان مخصص (من الغليظ إلى الرفيع)', 'Default level': 'المستوى الافتراضي', 'Note names': 'أسماء النوتات',
  'Auto (from key)': 'تلقائي (حسب المقام)', Sharps: 'دييز (#)', Flats: 'بيمول (b)', 'Left-handed diagrams': 'أشكال لليد اليسرى', 'Reference pitch A4': 'طبقة المرجع A4',
  Server: 'الخادم', 'max song length': 'أقصى طول للأغنية', 'Server unreachable (offline mode: cached songs only).': 'لا يمكن الوصول للخادم (وضع دون اتصال: الأغاني المحفوظة فقط).',
  'Update YouTube downloader (yt-dlp)': 'تحديث أداة تنزيل يوتيوب (yt-dlp)', 'Interface language': 'لغة الواجهة', 'Chord names': 'أسماء الكوردات',
  'This server needs an access token —': 'هذا الخادم يحتاج رمز دخول —', 'enter it in Settings': 'أدخله في الإعدادات',
  'Set your ChordLab server address in': 'أدخل عنوان خادم ChordLab في',
  'to analyse songs. Chord sheets, tuner, trainer and live chords work offline.': 'لتحليل الأغاني. أوراق الكوردات والدوزان والتدريب والاكتشاف المباشر تعمل دون اتصال.',
  '— none —': '— لا شيء —', available: 'متاح', 'not installed': 'غير مثبّت',
  'Analysing…': 'جارٍ التحليل…', 'Delete "{x}"?': 'حذف "{x}"؟',
  // sections, stems, keys
  Intro: 'المقدمة', Verse: 'المقطع', Chorus: 'القرار', 'Pre-Chorus': 'ما قبل القرار', Bridge: 'الجسر', Outro: 'الخاتمة',
  Interlude: 'فاصل', Instrumental: 'موسيقى', Song: 'الأغنية',
  mix: 'المزيج', vocals: 'الغناء', drums: 'الطبول', other: 'أخرى', guitar: 'الجيتار', piano: 'البيانو',
  'Lead vocals': 'الصوت الرئيسي', 'Backing vocals': 'الكورال', 'Lead guitar': 'جيتار منفرد', 'Rhythm guitar': 'جيتار إيقاعي',
  Karaoke: 'كاريوكي', 'syncing words…': 'جارٍ مزامنة الكلمات…', 'timing estimated': 'التوقيت تقديري', 'Auto-scroll': 'تمرير تلقائي',
  'Auto-scroll while playing': 'تمرير تلقائي أثناء التشغيل', 'Color per chord': 'لون لكل كورد', 'tap a line to jump there': 'اضغط على سطر للانتقال إليه',
  'Sheet music': 'النوتة الموسيقية', 'Lead sheet': 'نوتة اللحن', 'Instrument part': 'نوتة الآلة', 'Chord chart': 'جدول الكوردات', 'Full score': 'النوتة الكاملة',
   'Key chart': 'جدول المقامات', Arranged: 'توزيع', 'As recorded': 'كما في التسجيل', Show: 'عرض', 'Notes + tab': 'نوتة + تاب',
  'Notes only': 'نوتة فقط', 'Tab only': 'تاب فقط', 'With words': 'مع الكلمات', 'Show inversions': 'إظهار الانقلابات', 'Key color': 'لون المفاتيح', Yellow: 'أصفر', Red: 'أحمر', Blue: 'أزرق',
  'All keys': 'كل المقامات', 'Play sheet': 'تشغيل النوتة', 'Print / PDF': 'طباعة / PDF', 'Rendering…': 'جارٍ الرسم…', 'chord chart': 'جدول الكوردات', 'Key chord chart': 'جدول كوردات المقامات',
  'highlighted = used in this song': 'المظلل = مستخدم في هذه الأغنية', 'Major key': 'مقام كبير', 'Minor key': 'مقام صغير', 'Root position': 'الوضع الأساسي', '1st inversion': 'الانقلاب الأول', '2nd inversion': 'الانقلاب الثاني',
  Melody: 'اللحن', 'Acoustic guitar': 'جيتار أكوستيك', 'Electric guitar': 'جيتار كهربائي', 'Bass guitar': 'جيتار باص',
  'Clean part written from the chords': 'نوتة مكتوبة من الكوردات', 'Notes transcribed from the recording': 'نوتات مستخرجة من التسجيل', 'Opens in Guitar Pro, MuseScore, TuxGuitar': 'يفتح في Guitar Pro و MuseScore و TuxGuitar',
  'Instruments': 'الآلات',
  'Sing': 'غناء',
  'Major': 'كبير',
  'Minor': 'صغير',
  'Tap to start the instruments': 'اضغط لتشغيل الآلات',
  'Loads the sound bank (1.3 MB) once. Use headphones for the lowest latency.': 'يحمّل بنك الأصوات (1.3 ميجا) مرة واحدة. استخدم سماعات لأقل تأخير.',
  'Octave': 'أوكتاف',
  'Grand piano': 'بيانو',
  'Electric piano': 'بيانو كهربائي',
  'Organ': 'أورغ',
  'Strings': 'وتريات',
  'Pad': 'باد',
  'Computer keys: A W S E D F T G Y H U J K': 'مفاتيح الكمبيوتر: A W S E D F T G Y H U J K',
  'Clean': 'نظيف',
  'Overdrive': 'أوفردرايف',
  'Distortion': 'ديستورشن',
  'Muted': 'مكتوم',
  'Steel strings': 'أوتار معدنية',
  'Nylon strings': 'أوتار نايلون',
  'Power chords': 'باور كورد',
  'Palm mute': 'كتم براحة اليد',
  'Pick a chord, then swipe across the strings or tap one string': 'اختر كورد ثم مرّر إصبعك على الأوتار أو اضغط وتراً واحداً',
  'Strum': 'ضرب',
  'Finger bass': 'باص بالأصابع',
  'Pick bass': 'باص بالريشة',
  'Slap bass': 'باص سلاب',
  'Synth bass': 'باص إلكتروني',
  'Highlighted = notes of the chosen chord (root in orange)': 'المظلل = نوتات الكورد المختار (الأساس بالبرتقالي)',
  'Groove': 'إيقاع',
  'Off': 'إيقاف',
  'Play over the groove, or use the keys Q W E R / A S D F / Space J K L': 'اعزف مع الإيقاع أو استخدم المفاتيح Q W E R / A S D F / Space J K L',
  'Crash': 'كراش',
  'Ride': 'رايد',
  'Open hat': 'هاي هات مفتوح',
  'Closed hat': 'هاي هات مغلق',
  'High tom': 'توم عالي',
  'Mid tom': 'توم وسط',
  'Floor tom': 'توم أرضي',
  'Clap': 'تصفيق',
  'Kick': 'كيك',
  'Snare': 'سنير',
  'Rim': 'حافة',
  'Tambourine': 'رق',
  'Rock': 'روك',
  'Pop': 'بوب',
  'Maqsoum': 'مقسوم',
  'Ballad': 'بالاد',
  'Record a melody': 'سجّل لحناً',
  'Start singing': 'ابدأ الغناء',
  'Reset key': 'إعادة المقام',
  'Play the chords along (use headphones)': 'اعزف الكوردات معي (استخدم سماعات)',
  'Also detect chords from my instrument': 'اكتشف الكوردات من آلتي أيضاً',
  'sing a note': 'غنِّ نوتة',
  'Key / scale': 'المقام / السلم',
  'listening…': 'جارٍ الاستماع…',
  'Chord that fits': 'الكورد المناسب',
  'Chords in this key': 'كوردات هذا المقام',
  'Progression so far': 'التسلسل حتى الآن',
  'My melody': 'لحني',
  'Sing (or hum) a melody over the click. ChordLab transcribes it, finds the key and scale, writes chords under it and makes a lead sheet you can print.': 'غنِّ (أو دندن) لحناً مع النقرات. يقوم ChordLab بتدوينه وإيجاد المقام والسلم وكتابة الكوردات وصنع نوتة قابلة للطباعة.',
  'Beats per bar': 'نبضات في المازورة',
  'Chords per bar': 'كوردات في المازورة',
  'Record': 'تسجيل',
  'Recording': 'جارٍ التسجيل',
  'Stop and analyse': 'إيقاف وتحليل',
  'Analysing your melody…': 'جارٍ تحليل لحنك…',
  'Tip: use headphones so the click is not recorded. One bar of count-in is played before recording starts.': 'نصيحة: استخدم سماعات حتى لا تُسجَّل النقرات. تُعزف مازورة عدّ قبل بدء التسجيل.',
  Guitar: 'جيتار', Ukulele: 'يوكوليلي', Mandolin: 'ماندولين', Banjo: 'بانجو', Compare: 'مقارنة',
  'Show the chord on several instruments at once': 'اعرض الكورد على عدة آلات معاً', 'Upcoming chords': 'الكوردات القادمة',
  Piano: 'البيانو', Drums: 'الطبول', Bass: 'الباص', Other: 'أخرى', major: 'ماجير', minor: 'مينور',
}

export function lang(): Lang { return useSettings.getState().lang }

/** Translate an English UI string. `{name}` placeholders are filled from vars. */
export function t(s: string, vars?: Record<string, string | number>): string {
  let out = lang() === 'ar' ? AR[s] ?? s : s
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.replace(`{${k}}`, String(v))
  return out
}

export function defaultLang(): Lang {
  try { return navigator.language?.toLowerCase().startsWith('ar') ? 'ar' : 'en' } catch { return 'en' }
}

/** "Chorus 2" -> "القرار 2" */
export function sectionName(name: string): string {
  const m = /^(.*?)(\s+\d+)?$/.exec(name || '')
  return m ? t(m[1]) + (m[2] || '') : name
}

/** "F# major" -> "F# ماجير" */
export function keyText(name: string | undefined): string {
  if (!name) return ''
  return name.replace(/\b(major|minor)\b/, (w) => t(w))
}
