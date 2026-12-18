import { ChevronRight, Heart } from "lucide-react";

export default function NewsListCard({ article, badgeColor, liked, pending, onOpen, onLike }) {
  return (
    <div
      className="min-w-0 overflow-hidden cursor-pointer group flex flex-col modal-main focus:outline-none focus:ring-2 focus:ring-[var(--secondary-color)]/60"
      role="button"
      tabIndex={0}
      onClick={() => onOpen(article)}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || !["Enter", " "].includes(event.key)) return;
        event.preventDefault();
        onOpen(article);
      }}
    >
      <div className="h-40 shrink-0 overflow-hidden relative">
        <img src={article.image} alt={article.title}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
      </div>
      <div className="p-6 flex flex-col flex-1 relative pb-16">
        <div className="flex flex-wrap items-center justify-between gap-1 mb-3">
          <span className="px-2 py-0.5 text-[10px] font-bold uppercase text-white rounded-md" style={{ backgroundColor: badgeColor }}>
            {article.type}
          </span>
          <span className="text-xs text-[var(--white-color)] font-medium">{article.dateLabel}</span>
        </div>
        <h3 className="text-lg font-bold text-[var(--ins-text-white)] mb-2 leading-tight group-hover:text-[var(--secondary-color)] transition-colors">
          {article.title}
        </h3>
        <p className="text-sm text-[var(--gray-color)] flex-1 line-clamp-3">{article.description}</p>
        <button type="button" className="mt-4 flex items-center text-[var(--secondary-color)] text-sm font-bold"
          onClick={event => { event.stopPropagation(); onOpen(article); }} tabIndex={-1}>
          Leer más <ChevronRight size={16} />
        </button>
        <button type="button"
          className="absolute bottom-5 right-5 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1.5 bg-black/25 hover:bg-black/40 border border-white/15 transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
          onClick={event => { event.stopPropagation(); onLike(event, article); }}
          disabled={pending} aria-label={liked ? "Quitar like" : "Dar like"}>
          <Heart size={15} className={liked ? "text-red-500 fill-red-500" : "text-[var(--ins-text-white)]"} />
          <span className="text-xs font-semibold text-[var(--ins-text-white)]">{Number(article.likesCount || 0)}</span>
        </button>
      </div>
    </div>
  );
}
