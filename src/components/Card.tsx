const colorStyles = {
  blue: "bg-blue-200 border-blue-250",
  orange: "bg-orange-50 border-orange-200",
  green: "bg-green-50 border-green-200",
  red: "bg-red-50 border-red-200",
  purple: "bg-purple-50 border-purple-200",
  yellow: "bg-yellow-50 border-yellow-200",
  gray: "bg-gray-50 border-gray-200",
  white: "bg-white border-gray-200",
  };

export function Card({ title, color = "white", children }: { title: string; color?: keyof typeof colorStyles; children: React.ReactNode }) {
  return (
    <div className={`rounded-xl border border-zinc-200 ${colorStyles[color]} p-5 shadow-sm`}>
      <h2 className="mb-3 text-sm font-semibold uppercase text-zinc-500">{title}</h2>
      {children}
    </div>
  );
}
