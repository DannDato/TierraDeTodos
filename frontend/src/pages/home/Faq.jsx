import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronDown, MessageSquarePlus, Search } from 'lucide-react';
import Footer from '../../components/home/Footer';
import Navbar from '../../components/home/Navbar';
import Button from '../../elements/Button';
import { faqSections } from './faqContent';

function normalize(text) {
  return text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

export default function Faq({ embedded = false }) {
  const navigate = useNavigate();
  const ticketsPath = embedded ? "/launcher/tickets" : "/tickets";
  const [query, setQuery] = useState('');
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  const sections = terms.length ? faqSections.map(section => ({
    ...section,
    questions: section.questions.filter(([question, answer]) => {
      const text = normalize([section.title, question, answer].join(' '));
      return terms.every(term => text.includes(term));
    }),
  })).filter(section => section.questions.length) : faqSections;
  const total = sections.reduce((count, section) => count + section.questions.length, 0);

  return (
    <>
      {!embedded && <div className="[&>header]:bg-[var(--black-color)]/90"><Navbar /></div>}
      <main className="min-h-screen bg-[var(--white-color)] text-[var(--black-color)]">
        <header className={embedded ? "px-5 py-8 text-center sm:py-12" : "px-5 pb-8 pt-28 text-center sm:pb-12 sm:pt-32"}>
          <div className="mx-auto max-w-3xl px-4">
            <h1 className="text-3xl font-extrabold tracking-tight sm:text-5xl">Preguntas frecuentes</h1>
            <div className="mx-auto mt-3 h-1 w-12 rounded-full bg-[var(--secondary-color)]" />
            <p className="mt-4 text-sm text-[var(--ins-text-dark)] sm:text-base">Encuentra ayuda para TDT, Minecraft y tu cuenta de Tierra de Todos.</p>
          </div>
        </header>
        <div className="mx-auto max-w-6xl px-5 pb-14 sm:px-8 sm:pb-20">
          <div className="rounded-3xl border border-black/10 bg-white/25 p-4 sm:p-6">
            <label htmlFor="faq-search" className="mb-2 block text-sm font-semibold">Buscar en la FAQ</label>
            <div className="relative">
              <Search size={18} aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[var(--ins-text-dark)]" />
              <input id="faq-search" type="search" value={query} onChange={event => setQuery(event.target.value)}
                placeholder="Ej. no inicia, MezzConfig, recuperar contraseña"
                className="w-full rounded-xl border border-black/15 bg-white/45 py-3 pl-11 pr-4 text-sm placeholder:text-[var(--ins-text-dark)] focus:border-[var(--hover-secondary)] focus:outline-none" />
            </div>
            {terms.length > 0 && (
              <p className="mt-3 text-xs text-[var(--ins-text-dark)]" role="status">
                {total} {total === 1 ? 'resultado' : 'resultados'}
              </p>
            )}
          </div>

          {sections.length > 0 ? (
            <div className="mt-7 grid items-start gap-6 lg:grid-cols-[13rem_minmax(0,1fr)]">
              <nav aria-label="Temas de ayuda" className="rounded-2xl border border-black/10 bg-white/25 p-3 lg:sticky lg:top-28">
                <ul className="flex flex-wrap gap-1.5 lg:flex-col">
                  {sections.map(section => (
                    <li key={section.id}>
                      <a href={'#' + section.id} className="block rounded-xl px-3 py-2 text-sm font-medium text-[var(--ins-text-dark)] transition-colors hover:bg-black/5 hover:text-[var(--hover-secondary)]">
                        {section.title}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
              <div className="min-w-0 space-y-6">
                {sections.map(({ id, title, questions }) => (
                  <section key={id} id={id} aria-labelledby={id + '-title'} className="scroll-mt-28 rounded-3xl border border-black/10 bg-white/25">
                    <header className="px-5 pb-2 pt-5 sm:px-6">
                      <h2 id={id + '-title'} className="text-xl font-extrabold sm:text-2xl">{title}</h2>
                      <div className="mt-2 h-0.5 w-8 rounded-full bg-[var(--secondary-color)]" />
                    </header>
                    <div className="divide-y divide-black/10 px-5 sm:px-6">
                      {questions.map(([question, answer, target, label]) => (
                        <details key={question} className="group">
                          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-4 text-sm font-semibold transition-colors hover:text-[var(--hover-secondary)] [&::-webkit-details-marker]:hidden">
                            {question}
                            <ChevronDown size={17} aria-hidden="true" className="shrink-0 text-[var(--ins-text-dark)] transition-transform motion-reduce:transition-none group-open:rotate-180" />
                          </summary>
                          <p className="max-w-[75ch] pb-4 text-sm leading-relaxed text-[var(--ins-text-dark)]">{answer}</p>
                          {target && (
                            <Link to={target === "/tickets" ? ticketsPath : target} target={embedded && target !== "/tickets" ? "_blank" : undefined} rel={embedded ? "noreferrer" : undefined} className="mb-4 inline-block text-sm font-semibold text-[var(--hover-secondary)] underline-offset-4 hover:underline">
                              {label}
                            </Link>
                          )}
                        </details>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-6 rounded-2xl border border-black/10 bg-white/25 p-5">
              <p className="mb-3 text-sm text-[var(--ins-text-dark)]">No encontramos esa consulta. Prueba con el nombre del mod, un código de error o el nombre de la pantalla.</p>
              <Button variant="outline" size="sm" className="border-[var(--hover-secondary)]! text-[var(--hover-secondary)]! hover:bg-black/5!" onClick={() => setQuery('')}>Limpiar búsqueda</Button>
            </div>
          )}

          <section className="mt-7 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-black/10 bg-white/25 p-5">
            <h2 className="text-lg font-bold">¿Todavía necesitas ayuda?</h2>
            <Button className="bg-[var(--hover-secondary)]! hover:brightness-90" onClick={() => navigate(ticketsPath)}>
              <MessageSquarePlus size={17} aria-hidden="true" /> Crear un reporte
            </Button>
          </section>
        </div>
      </main>
      {!embedded && <Footer />}
    </>
  );
}
