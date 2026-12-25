type Lang = "ru" | "en";
const text = (lang: Lang, ru: string, en: string) => lang === "ru" ? ru : en;

export const internetPlaces = [
  { name: "ПРОСТО на Карповке", nameEn: "PROSTO on Karpovka", address: "наб. реки Карповки, 5АК, 5 этаж", addressEn: "5AK Karpovka River Embankment, 5th floor", description: "Бесплатный молодёжный коворкинг для 14–35 лет: WiFi, тихая зона, ноутбук и МФУ. Нужна предварительная регистрация.", descriptionEn: "Free youth coworking for ages 14–35: WiFi, a quiet area, a laptop and a multifunction printer. Advance registration is required.", url: "https://www.prostospb.team/coworking/karpovka" },
  { name: "Ясная Поляна", nameEn: "Yasnaya Polyana", address: "ул. Льва Толстого, 1–3", addressEn: "1–3 Lva Tolstogo Street", description: "Большой платный коворкинг в 3 минутах от метро: тихие и общие зоны, кухни, печать/сканирование.", descriptionEn: "Large paid coworking space 3 minutes from the metro: quiet and shared areas, kitchens, printing and scanning.", url: "https://coworkingspb.ru/" },
  { name: "Контекст", nameEn: "Context", address: "ул. Рентгена, 9, лит. Б", addressEn: "9 Rentgena Street, building letter B", description: "Небольшой коворкинг, около 10 минут пешком; подходит для спокойной подготовки и работы.", descriptionEn: "A small coworking space about a 10-minute walk away, suitable for quiet study and work.", url: "https://context.place/contact" },
  { name: "CASE Петроградская", nameEn: "CASE Petrogradskaya", address: "ул. Кропоткина, 1И", addressEn: "1I Kropotkina Street", description: "Сервисный офис и коворкинг с рабочими местами и переговорными; скорее вариант для регулярной работы.", descriptionEn: "Serviced office and coworking space with desks and meeting rooms, suited to regular work.", url: "https://caseclub.work/" },
  { name: "Антикафе PostScriptum", nameEn: "PostScriptum time café", address: "Каменноостровский пр., 38, 2 этаж", addressEn: "38 Kamennoostrovsky Avenue, 2nd floor", description: "Таймкафе рядом с метро: можно сидеть с ноутбуком, платить за время, есть настольные игры и чай.", descriptionEn: "A time café near the metro where you can work on your laptop and pay for the time spent. Board games and tea are available.", url: "https://anticafe-ps.ru/" },
] as const;

export function InternetPanel({ lang, onOpenMessages }: { lang: Lang; onOpenMessages: () => void }) {
  return <section className="page-panel internet-panel">
    <h2>{text(lang, "Интернет до получения SIM-карты", "Internet access before getting a SIM card")}</h2>
    <p>{text(lang, "Сохраните список интернет-кафе, куда вы можете прийти, чтобы быть на связи.", "Save this list of internet cafés where you can go to stay connected.")}</p>
    <h3>{text(lang, "В районе ст. м. «Петроградская»", "Near Petrogradskaya metro station")}</h3>
    <div className="internet-places">{internetPlaces.map((place) => <article className="internet-place" key={place.url}>
      <h3><a className="location-link" href={place.url} target="_blank" rel="noopener noreferrer">{lang === "ru" ? place.name : place.nameEn} <span aria-hidden="true">↗</span></a></h3>
      <dl><div><dt>{text(lang, "Адрес", "Address")}</dt><dd>{lang === "ru" ? place.address : place.addressEn}</dd></div><div><dt>{text(lang, "Что есть", "Facilities")}</dt><dd>{lang === "ru" ? place.description : place.descriptionEn}</dd></div></dl>
    </article>)}</div>
    <p>{text(lang, "Если нужна помощь с доступом к интернету, напишите администратору в личном кабинете.", "If you need help with internet access, message the administrator in your account.")}</p>
    <button className="outline-button" onClick={onOpenMessages}>{text(lang, "Написать администратору", "Message administrator")}</button>
  </section>;
}
