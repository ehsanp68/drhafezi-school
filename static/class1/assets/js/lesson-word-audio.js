/* پیکربندی صدای واژه‌ها؛ زمان قطعه‌ها بر حسب ثانیه است. */
const LESSON_WORD_AUDIO = {
  "1": {
    "src": "assets/audio/words-01-04.mp3",
    "segments": [
      [
        0,
        0.45
      ],
      [
        0.84,
        1.45
      ],
      [
        1.66,
        2.08
      ],
      [
        2.33,
        2.66
      ]
    ]
  },
  "2": {
    "wordLabels": ["باد", "داد", "اَدَب", "آباد", "دادا", "آداب"],
    "wordOverrides": {
      "0": { "word": "باد", "src": "assets/audio/lesson-02/word-01.mp3" },
      "1": { "word": "داد", "src": "assets/audio/lesson-02/word-02.mp3?v=lesson-02-pronunciation-fix-1" },
      "2": { "word": "اَدَب", "src": "assets/audio/lesson-02/word-03.mp3?v=lesson-02-volume-boost-1" },
      "3": { "word": "آباد", "src": "assets/audio/lesson-02/word-04.mp3" },
      "4": { "word": "دادا", "src": "assets/audio/lesson-02/word-05.mp3?v=lesson-02-pronunciation-fix-1" },
      "5": { "word": "آداب", "src": "assets/audio/lesson-02/word-06.mp3" }
    }
  },
  "3": {
    "wordOverrides": {
      "0": { "word": "بادام", "src": "assets/audio/lesson-03/word-01.mp3?v=lesson-03-words-voice-1" },
      "1": { "word": "سَبَد", "src": "assets/audio/lesson-03/word-02.mp3?v=lesson-03-fa-pronunciation-5" },
      "2": { "word": "آدَم", "src": "assets/audio/lesson-03/word-03.mp3?v=lesson-03-words-voice-1" },
      "3": { "word": "سام", "src": "assets/audio/lesson-03/word-05.mp3?v=lesson-03-fa-pronunciation-5" },
      "4": { "word": "اَسباب", "src": "assets/audio/lesson-03/word-07.mp3?v=lesson-03-word-volume-boost-1" },
      "5": { "word": "داس", "src": "assets/audio/lesson-03/word-08.mp3?v=lesson-03-added-words-1" },
      "6": { "word": "اَسَد", "src": "assets/audio/lesson-03/word-09.mp3?v=lesson-03-word-volume-boost-1" },
      "7": { "word": "آدامس", "src": "assets/audio/lesson-03/word-10.mp3?v=lesson-03-adamas-voice-2" }
    }
  },
  "4": {
    "wordOverrides": {
      "0": { "word": "تاب", "src": "assets/audio/lesson-04/word-01.wav?v=lesson-04-volume-boost-1" },
      "1": { "word": "توت", "src": "assets/audio/lesson-04/word-02.wav?v=lesson-04-volume-boost-1" },
      "2": { "word": "ماست", "src": "assets/audio/lesson-04/word-05.wav" },
      "3": { "word": "دَست", "src": "assets/audio/lesson-04/word-06.wav?v=lesson-04-volume-boost-1" },
      "4": { "word": "دوست", "src": "assets/audio/lesson-04/word-07.wav?v=lesson-04-volume-boost-1" },
      "5": { "word": "دود", "src": "assets/audio/lesson-04/word-08.wav" },
      "6": { "word": "اَست", "src": "assets/audio/lesson-04/word-09.wav?v=lesson-04-volume-boost-1" },
      "7": { "word": "سود", "src": "assets/audio/lesson-04/word-10.wav?v=lesson-04-volume-boost-1" },
      "8": { "word": "بَست", "src": "assets/audio/lesson-04/word-11.wav?v=lesson-04-volume-boost-1" },
      "9": { "word": "بود", "src": "assets/audio/lesson-04/word-12.wav" }
    }
  },
  "5": {
    "wordOverrides": {
      "0": { "word": "نان", "src": "assets/audio/lesson-05/word-01.wav" },
      "1": { "word": "باران", "src": "assets/audio/lesson-05/word-02.wav" },
      "2": { "word": "نور", "src": "assets/audio/lesson-05/word-04.wav" },
      "3": { "word": "آرام", "src": "assets/audio/lesson-05/word-05.wav" },
      "4": { "word": "مَرد", "src": "assets/audio/lesson-05/word-06.wav" },
      "5": { "word": "مادَر", "src": "assets/audio/lesson-05/word-07.wav" },
      "6": { "word": "مَردم", "src": "assets/audio/lesson-05/word-08.wav" },
      "7": { "word": "نَرم", "src": "assets/audio/lesson-05/word-09.wav" },
      "8": { "word": "سَرد", "src": "assets/audio/lesson-05/word-10.wav" },
      "9": { "word": "دانا", "src": "assets/audio/lesson-05/word-11.wav" },
      "10": { "word": "دور", "src": "assets/audio/lesson-05/word-12.wav" },
      "11": { "word": "اَنار", "src": "assets/audio/lesson-05/word-13.wav" },
      "12": { "word": "تابان", "src": "assets/audio/lesson-05/word-14.wav" },
      "13": { "word": "نام", "src": "assets/audio/lesson-05/word-16.wav" },
      "14": { "word": "دَرمان", "src": "assets/audio/lesson-05/word-19.wav?v=lesson-05-word-19-volume-1" }
    }
  },
  "6": {
    "wordLabels": ["زَبان","زور","سیب","زَرد","زود","زمان","ایران","آزاد","راز","سیمین","ساری","آستین","دینی","ایرانی","سینی","اَبری","بَستَنی","می‌بارَد","می‌دانَد","بَرمی‌دارَد","اَمین","اَمیر","دوربین","مینا","بیمار","ایستاد","تَمرین","ایمان","میناب","زیبا","زانو","بازار","سرباز","تمیز","مازندران","سبز","ساناز","ارزان","نازنین","بازی","سوزن","ابزار","زیرا","ترازو","زنبور"],
    "wordOverrides": {
      "0": { "word": "زَبان", "src": "assets/audio/lesson-06/word-01.wav?v=lesson-06-standalone-2" },
      "1": { "word": "زور", "src": "assets/audio/lesson-06/word-04.wav?v=lesson-06-standalone-2" },
      "2": { "word": "سیب", "src": "assets/audio/lesson-06/word-05.wav?v=lesson-06-standalone-2" },
      "3": { "word": "زَرد", "src": "assets/audio/lesson-06/word-08.wav?v=lesson-06-standalone-2" },
      "4": { "word": "زود", "src": "assets/audio/lesson-06/word-09.wav?v=lesson-06-standalone-2" },
      "5": { "word": "زمان", "src": "assets/audio/lesson-06/word-10.wav?v=lesson-06-standalone-2" },
      "6": { "word": "ایران", "src": "assets/audio/lesson-06/word-11.wav?v=lesson-06-standalone-2" },
      "7": { "word": "آزاد", "src": "assets/audio/lesson-06/word-14.wav?v=lesson-06-standalone-2" },
      "8": { "word": "راز", "src": "assets/audio/lesson-06/word-15.wav?v=lesson-06-standalone-2" },
      "9": { "word": "سیمین", "src": "assets/audio/lesson-06/word-18.wav?v=lesson-06-standalone-2" },
      "10": { "word": "ساری", "src": "assets/audio/lesson-06/word-19.wav?v=lesson-06-standalone-2" },
      "11": { "word": "آستین", "src": "assets/audio/lesson-06/word-20.wav?v=lesson-06-standalone-2" },
      "12": { "word": "دینی", "src": "assets/audio/lesson-06/word-21.wav?v=lesson-06-standalone-2" },
      "13": { "word": "ایرانی", "src": "assets/audio/lesson-06/word-22.wav?v=lesson-06-standalone-2" },
      "14": { "word": "سینی", "src": "assets/audio/lesson-06/word-23.wav?v=lesson-06-standalone-2" },
      "15": { "word": "اَبری", "src": "assets/audio/lesson-06/word-24.wav?v=lesson-06-standalone-2" },
      "16": { "word": "بَستَنی", "src": "assets/audio/lesson-06/word-25.wav?v=lesson-06-standalone-2" },
      "17": { "word": "می‌بارَد", "src": "assets/audio/lesson-06/word-26.wav?v=lesson-06-standalone-2" },
      "18": { "word": "می‌دانَد", "src": "assets/audio/lesson-06/word-27.wav?v=lesson-06-standalone-2" },
      "19": { "word": "بَرمی‌دارَد", "src": "assets/audio/lesson-06/word-28.wav?v=lesson-06-standalone-2" },
      "20": { "word": "اَمین", "src": "assets/audio/lesson-06/word-29.wav?v=lesson-06-standalone-2" },
      "21": { "word": "اَمیر", "src": "assets/audio/lesson-06/word-30.wav?v=lesson-06-standalone-2" },
      "22": { "word": "دوربین", "src": "assets/audio/lesson-06/word-31.wav?v=lesson-06-standalone-2" },
      "23": { "word": "مینا", "src": "assets/audio/lesson-06/word-32.wav?v=lesson-06-standalone-2" },
      "24": { "word": "بیمار", "src": "assets/audio/lesson-06/word-33.wav?v=lesson-06-standalone-2" },
      "25": { "word": "ایستاد", "src": "assets/audio/lesson-06/word-34.wav?v=lesson-06-standalone-2" },
      "26": { "word": "تَمرین", "src": "assets/audio/lesson-06/word-35.wav?v=lesson-06-standalone-2" },
      "27": { "word": "ایمان", "src": "assets/audio/lesson-06/word-36.wav?v=lesson-06-standalone-2" },
      "28": { "word": "میناب", "src": "assets/audio/lesson-06/word-37.wav?v=lesson-06-standalone-2" },
      "29": { "word": "زیبا", "src": "assets/audio/lesson-06/word-38.wav?v=lesson-06-standalone-2" },
      "30": { "word": "زانو", "src": "assets/audio/lesson-06/word-39.wav?v=lesson-06-added-words-1" },
      "31": { "word": "بازار", "src": "assets/audio/lesson-06/word-40.wav?v=lesson-06-added-words-1" },
      "32": { "word": "سرباز", "src": "assets/audio/lesson-06/word-41.wav?v=lesson-06-added-words-1" },
      "33": { "word": "تمیز", "src": "assets/audio/lesson-06/word-42.wav?v=lesson-06-added-words-1" },
      "34": { "word": "مازندران", "src": "assets/audio/lesson-06/word-43.wav?v=lesson-06-added-words-1" },
      "35": { "word": "سبز", "src": "assets/audio/lesson-06/word-44.wav?v=lesson-06-added-words-1" },
      "36": { "word": "ساناز", "src": "assets/audio/lesson-06/word-45.wav?v=lesson-06-added-words-1" },
      "37": { "word": "ارزان", "src": "assets/audio/lesson-06/word-46.wav?v=lesson-06-added-words-1" },
      "38": { "word": "نازنین", "src": "assets/audio/lesson-06/word-47.wav?v=lesson-06-added-words-1" },
      "39": { "word": "بازی", "src": "assets/audio/lesson-06/word-48.wav?v=lesson-06-added-words-1" },
      "40": { "word": "سوزن", "src": "assets/audio/lesson-06/word-49.wav?v=lesson-06-added-words-1" },
      "41": { "word": "ابزار", "src": "assets/audio/lesson-06/word-50.wav?v=lesson-06-added-words-1" },
      "42": { "word": "زیرا", "src": "assets/audio/lesson-06/word-51.wav?v=lesson-06-added-words-1" },
      "43": { "word": "ترازو", "src": "assets/audio/lesson-06/word-52.wav?v=lesson-06-added-words-1" },
      "44": { "word": "زنبور", "src": "assets/audio/lesson-06/word-53.wav?v=lesson-06-added-words-1" }
    }
  },
  "7": {
    "src": "assets/audio/words-07-08.mp3",
    "wordOverrides": {
      "0": { "word": "ماه", "src": "assets/audio/lesson-07/word-01.wav" },
      "1": { "word": "شَهر", "src": "assets/audio/lesson-07/word-02.wav" },
      "2": { "word": "شام", "src": "assets/audio/lesson-07/word-03.wav" },
      "3": { "word": "شَب", "src": "assets/audio/lesson-07/word-04.wav" },
      "4": { "word": "ناهار", "src": "assets/audio/lesson-07/word-05.wav" },
      "5": { "word": "شیرین", "src": "assets/audio/lesson-07/word-06.wav" },
      "6": { "word": "مهرَبان", "src": "assets/audio/lesson-07/word-07.wav" },
      "7": { "word": "هَشت", "src": "assets/audio/lesson-07/word-08.wav" },
      "8": { "word": "شاه", "src": "assets/audio/lesson-07/word-09.wav" },
      "9": { "word": "شانه", "src": "assets/audio/lesson-07/word-10.wav" },
      "10": { "word": "شنا", "src": "assets/audio/lesson-07/word-11.wav" },
      "11": { "word": "شیر", "src": "assets/audio/lesson-07/word-12.wav" },
      "12": { "word": "هَوا", "src": "assets/audio/lesson-07/word-13.wav" },
      "13": { "word": "هَسته", "src": "assets/audio/lesson-07/word-14.wav" },
      "14": { "word": "شَربَت", "src": "assets/audio/lesson-07/word-15.wav" },
      "15": { "word": "شاد", "src": "assets/audio/lesson-07/word-16.wav" },
      "16": { "word": "مهر", "src": "assets/audio/lesson-07/word-17.wav" },
      "17": { "word": "اشاره", "src": "assets/audio/lesson-07/word-18.wav" },
      "18": { "word": "مَدرسه", "src": "assets/audio/lesson-07/word-19.wav" },
      "19": { "word": "شیشه", "src": "assets/audio/lesson-07/word-20.wav" },
      "20": { "word": "هوش", "src": "assets/audio/lesson-07/word-21.wav" },
      "21": { "word": "شادی", "src": "assets/audio/lesson-07/word-22.wav" },
      "22": { "word": "نوش", "src": "assets/audio/lesson-07/word-23.wav" }
    },
    "segments": [
      [
        0,
        0.58
      ],
      [
        0.92,
        1.46
      ],
      [
        1.7,
        2.32
      ],
      [
        2.48,
        2.92
      ],
      [
        3.21,
        3.82
      ],
      [
        3.99,
        4.74
      ],
      [
        4.9,
        5.81
      ],
      [
        6.03,
        6.57
      ],
      [
        6.81,
        7.29
      ],
      [
        7.52,
        8.19
      ],
      [
        8.4,
        9.0
      ],
      [
        9.21,
        9.75
      ],
      [
        10.05,
        10.59
      ],
      [
        10.92,
        11.56
      ],
      [
        11.78,
        12.62
      ],
      [
        12.85,
        13.35
      ],
      [
        13.64,
        14.14
      ],
      [
        14.46,
        15.34
      ],
      [
        15.66,
        16.63
      ],
      [
        16.93,
        17.78
      ],
      [
        18.16,
        18.76
      ],
      [
        19.04,
        19.89
      ],
      [
        20.15,
        20.82
      ]
    ]
  },
  "8": {
    "src": "assets/audio/words-07-08.mp3",
    "segments": [
      [
        21.05,
        21.64
      ],
      [
        22.02,
        22.81
      ],
      [
        23.15,
        23.9
      ],
      [
        24.17,
        24.94
      ],
      [
        25.24,
        26.15
      ],
      [
        26.39,
        27.19
      ],
      [
        27.47,
        28.14
      ],
      [
        28.44,
        29.29
      ],
      [
        29.62,
        30.51
      ],
      [
        30.82,
        31.5
      ],
      [
        31.77,
        33.56
      ],
      [
        33.73,
        34.67
      ],
      [
        34.86,
        35.67
      ],
      [
        35.97,
        36.83
      ],
      [
        37.03,
        38.09
      ],
      [
        38.3,
        39.31
      ],
      [
        39.46,
        39.497
      ]
    ]
  },
  "9": {
    "src": "assets/audio/words-09-10.mp3",
    "segments": [
      [
        0,
        0.57
      ],
      [
        0.81,
        1.4
      ],
      [
        1.65,
        3.18
      ],
      [
        3.39,
        3.83
      ],
      [
        4.03,
        4.78
      ],
      [
        5.0,
        5.55
      ],
      [
        5.86,
        6.35
      ],
      [
        6.7,
        7.13
      ],
      [
        7.42,
        7.99
      ],
      [
        8.21,
        8.66
      ],
      [
        8.92,
        9.53
      ],
      [
        9.74,
        10.2
      ],
      [
        10.42,
        10.9
      ],
      [
        11.1,
        11.64
      ],
      [
        11.84,
        12.35
      ],
      [
        12.52,
        12.9
      ],
      [
        13.2,
        13.82
      ],
      [
        14.2,
        14.92
      ],
      [
        15.24,
        16.0
      ],
      [
        16.29,
        16.72
      ]
    ]
  },
  "10": {
    "src": "assets/audio/words-09-10.mp3",
    "segments": [
      [
        17.05,
        17.43
      ],
      [
        17.8,
        18.37
      ],
      [
        18.68,
        19.17
      ],
      [
        19.48,
        20.03
      ],
      [
        20.33,
        20.88
      ],
      [
        21.15,
        21.83
      ],
      [
        22.1,
        22.56
      ],
      [
        22.79,
        23.34
      ],
      [
        23.58,
        24.35
      ],
      [
        24.63,
        25.31
      ],
      [
        25.48,
        26.08
      ],
      [
        26.32,
        26.97
      ],
      [
        27.27,
        27.7
      ],
      [
        28.08,
        28.57
      ],
      [
        28.87,
        29.42
      ],
      [
        29.69,
        30.3
      ],
      [
        30.66,
        31.23
      ],
      [
        31.55,
        32.26
      ],
      [
        32.61,
        33.02
      ],
      [
        33.37,
        34.19
      ],
      [
        34.47,
        34.91
      ],
      [
        35.22,
        36.19
      ],
      [
        36.54,
        37.31
      ],
      [
        37.61,
        38.4
      ],
      [
        38.57,
        38.603
      ]
    ]
  },
  "11": {
    "src": "assets/audio/words-11-12.mp3",
    "segments": [
      [
        0,
        0.82
      ],
      [
        1.06,
        1.72
      ],
      [
        2.1,
        2.66
      ],
      [
        2.94,
        3.64
      ],
      [
        4.04,
        4.64
      ],
      [
        4.95,
        5.6
      ],
      [
        5.89,
        6.4
      ],
      [
        6.81,
        7.28
      ],
      [
        7.56,
        8.14
      ],
      [
        8.43,
        9.08
      ],
      [
        9.34,
        9.97
      ],
      [
        10.21,
        10.77
      ],
      [
        11.16,
        11.58
      ],
      [
        11.96,
        12.38
      ],
      [
        12.74,
        13.39
      ],
      [
        13.72,
        14.47
      ],
      [
        14.69,
        15.42
      ],
      [
        15.88,
        16.6
      ],
      [
        16.96,
        17.77
      ],
      [
        18.05,
        18.8
      ],
      [
        19.17,
        20.02
      ],
      [
        20.39,
        21.18
      ]
    ]
  },
  "12": {
    "src": "assets/audio/words-11-12.mp3",
    "segments": [
      [
        21.5,
        22.18
      ],
      [
        22.45,
        23.28
      ],
      [
        23.58,
        24.19
      ],
      [
        24.47,
        25.25
      ],
      [
        25.52,
        26.27
      ],
      [
        26.56,
        27.36
      ],
      [
        27.68,
        28.31
      ],
      [
        28.6,
        29.29
      ],
      [
        29.56,
        30.19
      ],
      [
        30.51,
        31.38
      ],
      [
        31.72,
        32.4
      ],
      [
        32.68,
        33.5
      ],
      [
        33.83,
        34.62
      ],
      [
        34.96,
        35.75
      ],
      [
        36.08,
        36.89
      ],
      [
        37.19,
        38.1
      ],
      [
        38.37,
        39.15
      ],
      [
        39.42,
        40.4
      ],
      [
        40.63,
        41.39
      ],
      [
        41.68,
        42.53
      ],
      [
        42.81,
        43.62
      ],
      [
        43.89,
        45.035
      ]
    ]
  },
  "13": {
    "src": "assets/audio/words-13-14.mp3",
    "segments": [
      [
        0,
        0.65
      ],
      [
        1.12,
        1.65
      ],
      [
        2.0,
        2.3
      ],
      [
        2.72,
        3.29
      ],
      [
        3.61,
        4.18
      ],
      [
        4.51,
        4.95
      ],
      [
        5.33,
        5.82
      ],
      [
        6.21,
        6.81
      ],
      [
        7.16,
        7.66
      ],
      [
        8.01,
        8.63
      ],
      [
        8.95,
        9.45
      ],
      [
        9.8,
        10.35
      ],
      [
        10.65,
        11.22
      ],
      [
        11.55,
        12.04
      ],
      [
        12.38,
        12.94
      ],
      [
        13.19,
        13.85
      ],
      [
        14.2,
        14.79
      ],
      [
        15.1,
        15.72
      ],
      [
        15.95,
        16.79
      ],
      [
        17.12,
        17.86
      ],
      [
        18.31,
        18.94
      ]
    ]
  },
  "14": {
    "src": "assets/audio/words-13-14.mp3",
    "segments": [
      [
        19.25,
        19.83
      ],
      [
        20.15,
        20.86
      ],
      [
        21.14,
        21.86
      ],
      [
        22.17,
        22.79
      ],
      [
        23.14,
        23.78
      ],
      [
        24.11,
        24.77
      ],
      [
        25.06,
        25.66
      ],
      [
        26.12,
        26.61
      ],
      [
        26.94,
        27.61
      ],
      [
        27.91,
        28.4
      ],
      [
        28.81,
        29.45
      ],
      [
        29.77,
        30.61
      ],
      [
        30.94,
        31.81
      ],
      [
        32.09,
        32.78
      ],
      [
        33.11,
        33.87
      ],
      [
        34.14,
        34.56
      ],
      [
        35.07,
        35.79
      ],
      [
        36.05,
        36.76
      ],
      [
        37.03,
        37.77
      ],
      [
        38.11,
        38.71
      ],
      [
        39.06,
        39.834
      ]
    ]
  },
  "15": {
    "src": "assets/audio/words-15-16.mp3",
    "segments": [
      [
        0,
        0.76
      ],
      [
        1.06,
        1.76
      ],
      [
        1.99,
        2.86
      ],
      [
        3.16,
        3.59
      ],
      [
        4.01,
        4.43
      ],
      [
        4.81,
        5.49
      ],
      [
        5.77,
        6.54
      ],
      [
        6.81,
        7.45
      ],
      [
        7.72,
        8.51
      ],
      [
        8.75,
        9.57
      ],
      [
        9.84,
        10.5
      ],
      [
        10.84,
        11.57
      ],
      [
        11.83,
        12.66
      ],
      [
        13.01,
        13.77
      ],
      [
        14.05,
        14.86
      ],
      [
        15.07,
        15.87
      ],
      [
        16.12,
        16.99
      ]
    ]
  },
  "16": {
    "src": "assets/audio/words-15-16.mp3",
    "segments": [
      [
        17.34,
        18.19
      ],
      [
        18.5,
        19.38
      ],
      [
        19.6,
        20.61
      ],
      [
        20.89,
        21.79
      ],
      [
        22.09,
        23.19
      ],
      [
        23.54,
        24.35
      ],
      [
        24.65,
        25.43
      ],
      [
        25.82,
        26.83
      ],
      [
        27.18,
        27.92
      ],
      [
        28.21,
        28.91
      ],
      [
        29.16,
        29.89
      ],
      [
        30.19,
        31.1
      ],
      [
        31.33,
        32.03
      ],
      [
        32.34,
        33.16
      ],
      [
        33.51,
        34.19
      ],
      [
        34.52,
        35.17
      ],
      [
        35.47,
        36.27
      ],
      [
        36.62,
        37.27
      ],
      [
        37.61,
        38.39
      ],
      [
        38.65,
        39.61
      ],
      [
        39.92,
        40.61
      ],
      [
        40.85,
        41.58
      ],
      [
        41.84,
        42.63
      ],
      [
        43.0,
        43.61
      ],
      [
        43.9,
        44.78
      ]
    ]
  },
  "17": {
    "src": "assets/audio/words-17-18.mp3",
    "segments": [
      [
        0,
        1.13
      ],
      [
        1.37,
        2.17
      ],
      [
        2.34,
        3.25
      ],
      [
        3.47,
        4.43
      ],
      [
        4.73,
        5.47
      ],
      [
        5.65,
        6.41
      ],
      [
        6.62,
        7.41
      ],
      [
        7.69,
        8.36
      ],
      [
        8.82,
        9.67
      ],
      [
        9.91,
        10.58
      ],
      [
        10.85,
        11.63
      ],
      [
        11.98,
        12.63
      ],
      [
        12.89,
        13.77
      ],
      [
        14.04,
        14.79
      ],
      [
        15.13,
        16.02
      ],
      [
        16.3,
        17.04
      ],
      [
        17.35,
        18.44
      ],
      [
        18.72,
        19.35
      ]
    ]
  },
  "18": {
    "src": "assets/audio/words-17-18.mp3",
    "segments": [
      [
        19.8,
        20.51
      ],
      [
        20.78,
        21.44
      ],
      [
        21.67,
        22.54
      ],
      [
        22.73,
        23.24
      ],
      [
        23.49,
        24.32
      ],
      [
        24.5,
        25.19
      ],
      [
        25.53,
        26.05
      ],
      [
        26.28,
        26.74
      ],
      [
        27.0,
        27.69
      ],
      [
        27.96,
        28.45
      ],
      [
        28.63,
        30.32
      ],
      [
        30.6,
        31.06
      ],
      [
        31.38,
        32.21
      ],
      [
        32.49,
        33.48
      ],
      [
        33.91,
        34.79
      ],
      [
        35.07,
        36.07
      ],
      [
        36.49,
        37.31
      ],
      [
        37.64,
        38.54
      ],
      [
        38.83,
        39.77
      ],
      [
        40.07,
        40.95
      ],
      [
        41.16,
        41.192
      ]
    ]
  },
  "19": {
    "src": "assets/audio/words-19-20.mp3",
    "segments": [
      [
        0,
        1.79
      ],
      [
        1.96,
        2.63
      ],
      [
        2.92,
        3.31
      ],
      [
        3.59,
        4.07
      ],
      [
        4.38,
        4.88
      ],
      [
        5.17,
        5.68
      ],
      [
        5.98,
        6.58
      ],
      [
        6.82,
        7.34
      ],
      [
        7.62,
        8.28
      ],
      [
        8.5,
        9.14
      ],
      [
        9.33,
        9.95
      ],
      [
        10.15,
        10.92
      ],
      [
        11.17,
        11.79
      ],
      [
        11.97,
        12.67
      ],
      [
        13.02,
        13.78
      ],
      [
        14.09,
        14.77
      ],
      [
        15.17,
        15.72
      ],
      [
        15.98,
        16.6
      ],
      [
        16.92,
        17.42
      ],
      [
        17.73,
        18.2
      ],
      [
        18.62,
        19.05
      ]
    ]
  },
  "20": {
    "src": "assets/audio/words-19-20.mp3",
    "segments": [
      [
        19.32,
        19.89
      ],
      [
        20.19,
        20.69
      ],
      [
        21.01,
        21.54
      ],
      [
        21.88,
        22.48
      ],
      [
        22.72,
        23.41
      ],
      [
        23.76,
        24.3
      ],
      [
        24.59,
        25.13
      ],
      [
        25.44,
        26.1
      ],
      [
        26.39,
        27.18
      ],
      [
        27.42,
        28.2
      ],
      [
        28.46,
        29.53
      ],
      [
        29.75,
        30.52
      ],
      [
        30.79,
        31.66
      ],
      [
        31.91,
        32.78
      ],
      [
        33.02,
        33.78
      ],
      [
        34.08,
        34.78
      ],
      [
        35.08,
        35.8
      ],
      [
        36.11,
        36.91
      ],
      [
        37.15,
        38.1
      ],
      [
        38.3,
        38.336
      ]
    ]
  },
  "21": {
    "src": "assets/audio/words-21-22.mp3",
    "segments": [
      [
        0,
        0.67
      ],
      [
        0.94,
        1.41
      ],
      [
        1.69,
        2.03
      ],
      [
        2.35,
        2.68
      ],
      [
        3.01,
        3.76
      ],
      [
        3.98,
        4.44
      ],
      [
        4.63,
        5.14
      ],
      [
        5.33,
        6.35
      ],
      [
        6.62,
        7.08
      ],
      [
        7.33,
        7.88
      ],
      [
        8.09,
        8.4
      ],
      [
        8.65,
        8.96
      ],
      [
        9.15,
        9.64
      ],
      [
        9.88,
        10.58
      ],
      [
        10.75,
        11.08
      ],
      [
        11.41,
        12.17
      ],
      [
        12.76,
        13.34
      ],
      [
        13.77,
        14.53
      ],
      [
        14.89,
        15.61
      ],
      [
        16.04,
        16.57
      ],
      [
        17.04,
        17.83
      ],
      [
        18.19,
        18.64
      ],
      [
        19.02,
        19.52
      ]
    ]
  },
  "22": {
    "src": "assets/audio/words-21-22.mp3",
    "segments": [
      [
        19.88,
        20.41
      ],
      [
        20.74,
        21.61
      ],
      [
        21.89,
        22.38
      ],
      [
        22.72,
        23.2
      ],
      [
        23.46,
        24.14
      ],
      [
        24.36,
        24.99
      ],
      [
        25.3,
        26.1
      ],
      [
        26.32,
        27.03
      ],
      [
        27.37,
        28.01
      ],
      [
        28.74,
        29.63
      ],
      [
        29.98,
        30.74
      ],
      [
        31.03,
        31.76
      ],
      [
        32.03,
        32.91
      ],
      [
        33.24,
        34.15
      ],
      [
        34.4,
        35.12
      ],
      [
        35.42,
        36.24
      ],
      [
        36.49,
        37.52
      ],
      [
        37.82,
        38.69
      ],
      [
        38.87,
        39.71
      ],
      [
        40.0,
        40.77
      ],
      [
        40.98,
        41.93
      ],
      [
        42.1,
        42.133
      ]
    ]
  }
};
