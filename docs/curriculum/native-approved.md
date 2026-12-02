# Lexicon items a native speaker stands behind

[ADR 0030](../adr/0030-teacher-forms-are-native-approved.md): an item is `reviewStatus: native_approved`, `reviewedBy: teacher-galilee` when its taught Arabic is a form Ben's teacher wrote or said and her lesson notes record it. The mark covers the Arabic form and its meaning, not the transliteration, the clip, the variants or the sentences. She speaks Galilee Arabic.

**190 items**: 83 from the first pass (2026-11-14) over the two notes files ([first pass](audit/native-teacher-2026-10-23.md), [second pass](audit/native-teacher-2026-11-03.md)), 93 from matching her whole notebook word by word (2026-11-28, [notebook match](audit/native-teacher-notebook-2026-11-28.md); rows whose note starts with "notebook"), 4 from her lesson of 2026-12-02 ([third pass](audit/native-teacher-2026-12-02.md); rows whose note starts with "2026-12-02"), and 10 that the catch-up lessons for her words (third pass §5) teach in the form her notes record: 8 from the first pass's new material, 2 from her lesson of 2026-12-02. Add a row in the PR that marks an item; remove it in the PR that edits the item's Arabic.

| Item | First taught | Taught form | The note that supports it |
|---|---|---|---|
| `c.marhaba` | u01.l1 | مرحبا | first pass, new material, "Greetings and courtesy" |
| `c.ahlan_wa_sahlan` | u01.l1 | أهلا وسهلا | notebook, "Greetings and courtesy" |
| `c.keefak` | u01.l2 | كيفَك؟ / كيفِك؟ | second pass, row "كيف حالك beside كيفك" |
| `w.mneeh` | u01.l2 | منيح / منيحة | notebook, "How are you and getting to know someone" |
| `c.tamam` | u01.l2 | تمام | notebook, "How are you and getting to know someone" |
| `c.sabah_elkheer` | u01.l3 | صباح الخير | notebook, "Greetings and courtesy" |
| `c.sabah_ennoor` | u01.l3 | صباح النور | notebook, "Greetings and courtesy" |
| `c.masa_elkheer` | u01.l3 | مسا الخير | notebook, "Greetings and courtesy" |
| `c.masa_ennoor` | u01.l3 | مسا النور | notebook, "Greetings and courtesy" |
| `w.ana` | u01.l4 | أنا | notebook, "Pronouns" |
| `c.yislamo` | u01.l5 | يسلمو | first pass, "She also confirmed, with no change" |
| `c.bye` | u01.l7 | باي | first pass, new material, "Greetings and courtesy" |
| `c.heek_heek` | u01.l7 | هيك هيك | first pass, new material, "How are you" |
| `c.keef_umoorak` | u01.l7 | كيف أمورَك؟ / كيف أمورِك؟ | first pass, new material, "How are you" |
| `c.shu_elwad3` | u01.l7 | شو الوضع؟ | first pass, new material, "How are you" |
| `w.ismi` | u02.l1 | اسمي | notebook, "How are you and getting to know someone" |
| `c.shu_ismak` | u02.l1 | شو اسمَك؟ / شو اسمِك؟ | notebook, "How are you and getting to know someone" |
| `w.tel_abib` | u02.l3 | تل أبيب | notebook, "How are you and getting to know someone" |
| `w.kaman` | u02.l3 | كمان | notebook, "Time and weekdays" |
| `w.talib` | u02.l3 | طالب / طالبة | notebook, "How are you and getting to know someone" |
| `w.saakin` | u02.l6 | ساكن / ساكنة | first pass, new material, "Getting to know someone" |
| `w.madine` | u02.l6 | مدينة | notebook, "Pronouns" |
| `c.min_ween_aslak` | u02.l7 | من وين أصلَك؟ | first pass, new material, "Getting to know someone" |
| `w.asl` | u02.l7 | أصل | first pass, new material, "Getting to know someone" |
| `c.shu_yaani` | u02.l8 | شو يعني ___؟ | notebook, "Words from the lesson" (شو يعني هاي الكلمة؟) |
| `w.mumkin` | u02.l8 | ممكن | notebook, "Greetings and courtesy" |
| `w.ta3aaruf` | u02.l9 | تعارف | first pass, new material, "Getting to know someone" |
| `w.ahwe` | u03.l1 | قهوة | notebook, "Sounds" |
| `w.shukran` | u03.l1 | شكرا | notebook, "Greetings and courtesy" |
| `w.ween` | u05.l1 | وين | notebook, "Question words" |
| `w.matam` | u05.l2 | مطعم | notebook, "Words from the lesson" |
| `w.soo` | u05.l2 | سوق | notebook, "The definite article" |
| `w.shari3` | u05.l3 | شارع | notebook, "The definite article" |
| `w.maktabe` | u05.l6 | مكتبة | notebook, "Pronouns" |
| `w.janoob` | u05.l7 | جنوب | first pass, new material, "Getting to know someone" |
| `w.markaz` | u05.l7 | مركز | first pass, new material, "Getting to know someone" |
| `w.talaate` | u06.l1 | ثلاثة | notebook, "Sounds" |
| `w.addesh` | u06.l1 | قدّيش | notebook, "Question words" (she writes ادّيش, with قدّيش beside it) |
| `w.kam` | u06.l6 | كم | notebook, "Question words" (أكم / كمّ) |
| `w.hada` | u07.l1 | هاد | first pass, "Later the same day" |
| `w.hay` | u07.l1 | هاي | first pass, new material, "Demonstratives" |
| `w.walad` | u07.l2 | ولد | notebook, "Pronouns" |
| `w.sitti` | u07.l3 | ستّي | notebook, "Pronouns" |
| `w.hadak` | u07.l6 | هداك | first pass, new material, "Time"; first pass, new material, "Demonstratives"; second pass, row G5 |
| `w.hadeek` | u07.l6 | هديك | first pass, new material, "Demonstratives" |
| `w.hadok` | u07.l6 | هدوك | first pass, new material, "Demonstratives" |
| `w.hadol` | u07.l6 | هدول | first pass, new material, "Demonstratives" |
| `w.zalame` | u07.l6 | زلمة | notebook, "Pronouns" |
| `w.shu` | u08.l1 | شو | notebook, "Question words" |
| `w.meen` | u08.l1 | مين | notebook, "Question words" |
| `c.shu_elakhbar` | u08.l1 | شو الأخبار؟ | notebook, "How are you and getting to know someone" |
| `w.leesh` | u08.l2 | ليش | notebook, "Question words" |
| `w.hek` | u08.l2 | هيك | notebook, "How are you and getting to know someone" (هيك هيك, بالزبط هيك) |
| `w.keef` | u08.l3 | كيف | notebook, "Question words" |
| `c.maa_meen` | u08.l3 | مع مين؟ | notebook, "Question words" |
| `c.keef_btool` | u08.l5 | كيف بقولو ___ بالعربي؟ | first pass, "Applied to the course", row `c.keef_btool` |
| `c.kaman_marra` | u08.l6 | كمان مرّة | first pass, new material, "Classroom words" |
| `w.jumle` | u08.l6 | جملة | first pass, new material, "Classroom words" |
| `w.kilme` | u08.l6 | كلمة | first pass, new material, "Classroom words" |
| `w.ayy` | u08.l6 | أيّ | notebook, "Question words" |
| `w.jawab` | u08.l7 | جواب | first pass, new material, "Classroom words" |
| `w.su2al` | u08.l7 | سؤال | first pass, new material, "Classroom words" |
| `c.mafhoom` | u08.l8 | مفهوم | first pass, new material, "Classroom words" |
| `w.tamreen` | u08.l8 | تمرين | first pass, new material, "Classroom words" |
| `w.waadeh` | u08.l8 | واضح | first pass, new material, "Classroom words" |
| `w.dars` | u08.l10 | درس | first pass, new material, "Classroom words" (درس / دروس) |
| `w.tarjame` | u08.l10 | ترجمة | first pass, new material, "Classroom words" (ترجم / ترجمة) |
| `w.khubz` | u09.l1 | خبز | notebook, "Sounds" |
| `c.sahhteen` | u09.l3 | صحّتين | first pass, "She also confirmed, with no change" |
| `w.zaaki` | u09.l3 | زاكي / زاكية | notebook, "Pronouns" |
| `w.fatoor` | u09.l5 | فطور | notebook, "Time and weekdays" |
| `w.asha` | u09.l5 | عشا | notebook, "Time and weekdays" |
| `w.jaaj` | u09.l8 | جاج | first pass, new material, "Other words" |
| `w.ka3ke` | u09.l8 | كعكة | first pass, new material, "Other words" |
| `w.3asal` | u09.l10 | عسل | first pass, new material, "Holidays" |
| `w.akle` | u09.l10 | أكلة | first pass, new material, "Travel (Greece)" |
| `w.nbeed` | u09.l10 | نبيذ | first pass, new material, "Holidays" |
| `w.shorba` | u09.l10 | شوربة | first pass, new material, "Other words" |
| `w.wajbe` | u09.l10 | وجبة | first pass, new material, "Other words" |
| `w.amees` | u10.l9 | قميص | first pass, new material, "Travel (Greece)" |
| `w.shante` | u10.l9 | شنطة | first pass, new material, "Travel (Greece)" |
| `w.awa3i` | u10.l9 | أواعي | notebook, "Holidays" |
| `w.basta` | u10.l10 | بسطة | first pass, new material, "Other words" |
| `w.baa2i` | u10.l10 | باقي | 2026-12-02: باقي "the rest" |
| `w.sa3a` | u11.l1 | ساعة | first pass, "She also confirmed, with no change" |
| `w.elduhr` | u11.l2 | الظهر | first pass, "Applied to the course", row `w.leel` |
| `w.elmasa` | u11.l2 | المسا | first pass, "Applied to the course", row `w.leel` |
| `w.issobh` | u11.l2 | الصبح | first pass, "Applied to the course", row `w.leel` |
| `w.leel` | u11.l2 | بالليل | first pass, "Applied to the course", row `w.leel` |
| `w.elarba3` | u11.l3 | الأربعا | first pass, "Applied to the course", row `w.elarba3` |
| `w.eltalat` | u11.l3 | الثلاثا | first pass, "Applied to the course", row `w.eltalat` |
| `w.yom` | u11.l3 | يوم | notebook, "Time and weekdays" |
| `w.elhad` | u11.l3 | الأحد | notebook, "Time and weekdays" |
| `w.elitnen` | u11.l3 | الاثنين | notebook, "Time and weekdays" (she writes الأثنين) |
| `w.elkhamis` | u11.l3 | الخميس | notebook, "Time and weekdays" |
| `w.eljum3a` | u11.l4 | الجمعة | second pass, row G6 |
| `w.yomeen` | u11.l4 | يومين | first pass, new material, "Time"; second pass, row G7 |
| `w.elsabt` | u11.l4 | السبت | notebook, "Time and weekdays" |
| `w.ba3d` | u11.l5 | بعد | notebook, "Time and weekdays" |
| `w.abl` | u11.l5 | قبل | notebook, "Time and weekdays" |
| `w.usbu3` | u11.l5 | أسبوع | notebook, "Time and weekdays" |
| `w.shahr` | u11.l8 | شهر | first pass, new material, "Time" |
| `w.asabee3` | u11.l9 | أسابيع | first pass, new material, "Time"; second pass, row G7 |
| `w.ashhur` | u11.l9 | أشهر | first pass, new material, "Time"; second pass, row G7 |
| `w.nuss_elleil` | u11.l9 | نصّ الليل | first pass, new material, "Time"; second pass, row G10 |
| `w.shahreen` | u11.l9 | شهرين | first pass, new material, "Time"; second pass, row G7 |
| `w.sinteen` | u11.l9 | سنتين | first pass, "Applied to the course", row `w.sana`; first pass, new material, "Time"; second pass, row G7 |
| `w.usbu3een` | u11.l9 | أسبوعين | first pass, new material, "Time"; second pass, row G7 |
| `c.wijh_issubh` | u11.l10 | وجه الصبح | first pass, new material, "Time"; second pass, row G10 |
| `c.3ala_bein` | u11.l10 | على بين | first pass, new material, "Time"; second pass, row G10 |
| `c.ma_3ada` | u11.l10 | ما عدا | first pass, new material, "Time" |
| `w.shughol` | u12.l1 | شغل | notebook, "How are you and getting to know someone" |
| `w.shirke` | u12.l1 | شركة | notebook, "Pronouns" |
| `w.ibri` | u12.l2 | عبراني | first pass, "Later the same day" |
| `w.arabi` | u12.l2 | عربيّ | notebook, "Time and weekdays" |
| `w.riyaada` | u12.l3 | رياضة | notebook, "Words from the lesson" |
| `w.huwwe` | u12.l4 | هو | notebook, "Pronouns" |
| `w.hiyye` | u12.l4 | هي | notebook, "Pronouns" |
| `w.ihna` | u12.l4 | إحنا | notebook, "Pronouns" |
| `w.imti7aan` | u12.l7 | امتحان | first pass, new material, "Other words" |
| `w.jaam3a` | u12.l7 | جامعة | first pass, new material, "Root families (ج.م.ع)" |
| `w.wazeefe` | u12.l7 | وظيفة | first pass, new material, "Classroom words" |
| `w.lugha` | u12.l7 | لغة | notebook, "How are you and getting to know someone" |
| `c.bit3allam` | u12.l7 | بتعلّم | notebook, "How are you and getting to know someone" |
| `w.kull` | u12.l8 | كلّ | notebook, "How are you and getting to know someone" |
| `c.barkod` | u12.l10 | بركض | notebook, "Time and weekdays" |
| `w.diraase` | u12.l12 | دراسة | first pass, new material, "Other words" |
| `w.musalsal` | u12.l12 | مسلسل | first pass, new material, "Getting to know someone" |
| `w.piano` | u12.l12 | بيانو | first pass, new material, "Other words" |
| `w.daghet` | u12.l12 | ضغط | notebook, "Words from the lesson" |
| `w.7al2a` | u12.l14 | حلقة | first pass, new material, "Other words" (حلقة / حلقات) |
| `w.sayyaara` | u13.l1 | سيّارة | notebook, "Sounds" |
| `w.itaar` | u13.l7 | قطار | notebook, "Sounds" |
| `w.laween` | u13.l7 | لوين | notebook, "Question words" |
| `w.taree2` | u13.l8 | طريق | 2026-12-02, "Words from the lesson" (طَريق, a road or path, beside طَريقة, a method) |
| `w.ghurfe` | u14.l1 | غرفة | notebook, "Sounds" |
| `w.maktab` | u14.l1 | مكتب | notebook, "Pronouns" |
| `w.madrase` | u14.l1 | مدرسة | notebook, "How are you and getting to know someone" |
| `c.ma3i` | u14.l3 | معي | notebook, "Pronouns" |
| `w.ijtimaa3` | u14.l4 | اجتماع | first pass, new material, "Root families (ج.م.ع)" |
| `c.illi` | u14.l4 | اللي | notebook, "Question words" |
| `w.istiraha` | u14.l5 | استراحة | notebook, "Time and weekdays" |
| `w.daw` | u14.l8 | ضو | notebook, "Sounds" |
| `w.ktaab` | u14.l9 | كتاب | notebook, "Pronouns" |
| `w.shareek` | u14.l12 | شريك | notebook, "Time and weekdays" |
| `w.sinn` | u16.l1 | سنّ | notebook, "The definite article" |
| `c.salamtak` | u16.l3 | سلامتك / سلامتكِ | first pass, "She also confirmed, with no change" |
| `w.ta3baan` | u16.l3 | تعبان / تعبانة | notebook, "How are you and getting to know someone" |
| `w.mabsoot` | u16.l3 | مبسوط / مبسوطة | notebook, "How are you and getting to know someone" |
| `w.mareed` | u16.l3 | مريض / مريضة | notebook, "How are you and getting to know someone" |
| `w.jism` | u16.l10 | جسم | 2026-12-02, "Words from the lesson" |
| `c.batmarran` | u16.l11 | بتمرّن | notebook, "Time and weekdays" |
| `w.humme` | u17.l3 | هنّي | first pass, "Applied to the course", row `w.humme`; first pass, new material, "Pronouns" |
| `c.wala_ishi` | u19.l5 | ولا إشي | notebook, "Greetings and courtesy" |
| `c.usbu3_eljay` | u20.l4 | الأسبوع الجاي | first pass, "She also confirmed, with no change" |
| `c.ba3d_bukra` | u20.l4 | بعد بكرا | 2026-12-02, "Time and weekdays" |
| `w.sha3r` | u21.l1 | شعر | notebook, "The definite article" |
| `w.shatreen` | u21.l2 | شاطرين | notebook, "Pronouns" |
| `w.akbar` | u21.l4 | أكبر | notebook, "Pronouns" |
| `w.ahsan` | u21.l4 | أحسن | notebook, "Pronouns" |
| `w.abyad` | u21.l5 | أبيض / بيضا | notebook, "Holidays" (أواعي بيضا, نبيذ أبيض) |
| `c.bdawwer_3ala` | u21.l5 | بدوّر على ___ | notebook, "How are you and getting to know someone" |
| `w.sana` | u22.l3 | سنة | first pass, "Applied to the course", row `w.sana` |
| `w.naas` | u22.l4 | ناس | second pass, row G9 |
| `c.kunna` | u22.l4 | كنّا | notebook, "Time and weekdays" |
| `c.3ashaan_hek` | u24.l2 | عشان هيك | notebook, "Holidays" |
| `w.lamma` | u24.l3 | لمّا | 2026-12-02, "Words from the lesson" |
| `c.akher_usbu3` | u24.l5 | آخر الأسبوع | first pass, "She also confirmed, with no change" |
| `c.allah_y3afeek` | u25.l1 | الله يعافيك / الله يعافيكِ | first pass, "She also confirmed, with no change" |
| `c.ya3teek_el3afye` | u25.l1 | يعطيك العافية / يعطيكِ العافية | first pass, "She also confirmed, with no change" |
| `c.3ala_albak` | u25.l2 | على قلبك / على قلبكِ | first pass, "She also confirmed, with no change" |
| `c.sahha` | u25.l2 | صحّة | first pass, "She also confirmed, with no change" |
| `c.tislam_iidak` | u25.l2 | يسلمو إيديك / يسلمو إيديكِ | first pass, "Decided" (يسلمو إيديك) |
| `w.mustashfa` | u25.l3 | مستشفى | notebook, "Pronouns" |
| `c.wala_yhimmak` | u26.l4 | ولا يهمّك / ولا يهمِّك | first pass, new material, "Greetings and courtesy" |
| `w.3eed` | u27.l1 | عيد | first pass, new material, "Holidays" |
| `w.intu` | u27.l1 | إنتو | first pass, new material, "Pronouns" |
| `c.allah_ybaarik_feek` | u27.l2 | الله يبارك فيك / الله يبارك فيكِ | first pass, new material, "Greetings and courtesy" |
| `c.3eed_milad` | u27.l3 | عيد ميلاد | first pass, new material, "Other words" |
| `w.jaame3` | u27.l3 | جامع | notebook, "Time and weekdays" |
| `c.mabrook` | u27.l4 | مبروك | first pass, new material, "Greetings and courtesy" |
| `w.3irs` | u27.l4 | عرس | notebook, "Words from the lesson" |
| `w.fikra` | u28.l1 | فكرة | first pass, new material, "Classroom words" |
| `w.sahh` | u28.l1 | صح | first pass, new material, "Classroom words" |
| `w.ghalat` | u28.l2 | غلط | first pass, new material, "Classroom words" |
| `c.mish_mushkile` | u30.l3 | مش مشكلة | first pass, new material, "Greetings and courtesy" |
| `w.mawdoo3` | u31.l1 | موضوع | first pass, new material, "Classroom words" |
| `c.awwal_marra` | u32.l1 | أوّل مرّة | notebook, "Words from the lesson" |
| `w.waja3` | u32.l2 | وجع | notebook, "Words from the lesson" |
| `w.tareeqa` | u34.l14 | طريقة | 2026-12-02: طَريقة "a way, a method", beside طَريق "a road" |

## Looked at and not marked

| Item | Why not |
|---|---|
| `w.inta`, `c.w_inta` | She says إنتِ to a man too; the course's إنتَ for a man is Ben's decision (first pass, "You to a man"). |
| `w.dawsha` | The transliteration follows her ة rule; the notes do not record the word from her. |
| `w.shmaal` | She gave شمال as "north"; the item teaches "left". |
| `c.raah` | She writes راح for the future; the item is "he went". |
| `w.sa3teen`, `w.elmaghrib` and the 60 or so words listed in the [notebook match](audit/native-teacher-notebook-2026-11-28.md) §3 | The form appears in her notebook only inside another phrase or in a sentence with no translation. |
| Items with a masculine and a feminine form of which the notes record one (`w.faahem`, `w.mit2aa3ed`, `w.mumtaaz`, `w.hadi`, `w.ahmar`, `w.bayyaa3`, `w.muallim`, `w.mubarmij`, `w.doktor`, `w.faadi`, `w.taweel`, `w.jdeed`, `w.mudeer`, `w.kbeer`, `c.tfaddal`, `c.law_samaht`, `c.tisbah_3ala_kheer`) | Marked when the notes record both forms. |

The whole notebook was matched on 2026-11-28 (open item I51, closed), and again with her lesson of 2026-12-02 ([third pass](audit/native-teacher-2026-12-02.md)). That pass found 43 more items her notes support on branches not merged yet (§2 there, open item I58): they are marked in the PR that brings them to `main`. New notes from her are matched the same way (ADR 0030 §5).
