import Banner from '../../elements/Banner';
import Footer from '../../components/home/Footer';
import MinecraftBackground from '../../components/home/MinecraftBackground';

export default function LauncherAuthLayout({ title, children }) {
  return (
    <>
      <MinecraftBackground />
      <Banner className="min-h-[640px] py-24 md:min-h-[800px]">
        <section className="mx-auto grid w-full max-w-4xl overflow-hidden rounded-3xl text-left shadow-2xl md:grid-cols-2">
          <div className="flex flex-col justify-center bg-[var(--white-color)] p-6 sm:p-10">
            <div className="mb-6">
              <h1 className="text-3xl font-bold text-[var(--black-color)]">{title}</h1>
              <div className="mt-2 h-1 w-12 rounded-full bg-[var(--secondary-color)]" />
            </div>
            <div className="space-y-4 text-[var(--ins-text-dark)]">{children}</div>
          </div>
          <div className="order-first flex flex-col items-center justify-center gap-3 bg-[var(--black-color)] p-6 text-center text-[var(--white-color)] md:order-none md:min-h-80 md:gap-6 md:p-10">
            <img src="/img/tdtLine.png" alt="Tierra de Todos" className="w-36 md:w-48" />
            <p className="text-sm font-semibold md:text-base">TierraDeTodos Launcher</p>
          </div>
        </section>
      </Banner>
      <Footer />
    </>
  );
}
