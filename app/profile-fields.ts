export const profileFields = [
  ["familyName", "Фамилия", "Family name"],
  ["givenName", "Имя", "Name"],
  ["homeCountry", "Страна", "Home country"],
  ["homeCity", "Родной город", "Home city"],
  ["nativeLanguage", "Родной язык", "Native language"],
  ["otherLanguages", "Какие еще языки вы знаете?", "What other languages do you speak?"],
  ["phone", "Телефон", "Mobile phone"],
  ["email", "Электронная почта", "Email"],
  ["parentEmail1", "Электронная почта родителя 1", "Parent 1 email address"],
  ["parentEmail2", "Электронная почта родителя 2", "Parent 2 email address"],
  ["birthDate", "Дата рождения", "Date of birth"],
  ["currentLocation", "Где вы сейчас находитесь?", "Current location"],
  ["russianStudy", "Где и сколько изучали русский язык?", "How long have you studied Russian, and where?"],
] as const;

export const russianSkills = [
  ["russianLetters", "Я знаю русские буквы", "I know Russian letters"],
  ["russianReading", "Я умею читать по-русски", "I can read Russian"],
  ["russianHandwriting", "Я умею писать по-русски от руки", "I can handwrite Russian"],
  ["russianSpeakingSome", "Я немного говорю по-русски", "I can speak Russian a little bit"],
  ["russianSpeakingWell", "Я хорошо говорю по-русски", "I can speak Russian good"],
] as const;
