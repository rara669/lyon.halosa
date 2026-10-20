import { Card } from "@/components/Card";


export async function Meteo() {
    
    const res = await fetch("https://api.open-meteo.com/v1/forecast?latitude=45.76&longitude=4.84&current=temperature_2m,weather_code,precipitation&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,weather_code&timezone=Europe/Paris");
    const data = await res.json();


    const weatherIcons: { [key: number]: string } = {
        0: "☀️",   // ciel dégagé
        1: "🌤️",   // plutôt dégagé
        2: "⛅",    // partiellement nuageux
        3: "☁️",   // couvert
        45: "🌫️",  // brouillard
        51: "🌦️",  // bruine légère
        61: "🌧️",  // pluie
        71: "🌨️",  // neige
        80: "🌦️",  // averses
        95: "⛈️",  // orage
    };

    const weatherCode = data.current.weather_code;

  return (
        <Card title="Meteo"  color="blue">
        <p className="text-zinc-700 text-4xl font-bold">{weatherIcons[weatherCode] ?? "❓"} {data.current.temperature_2m}°C</p>
        <div className="mt-4 flex gap-3 overflow-x-auto">
            {data.daily.time.map(( day : string, index : number) => (
            <div key={day} className="flex flex-col items-center text-sm">
            <p className="text-zinc-700 font-bold">{day.substring(8,10)}</p>
            <p>{weatherIcons[data.daily.weather_code[index]] ?? "❓"}</p>
            <p className="text-blue-500 font-bold">{data.daily.temperature_2m_max[index]}°</p>
            <p className="text-red-500 font-bold">{data.daily.temperature_2m_min[index]}°</p>
        </div>
        ))}
        </div>
        </Card>
  );
}
