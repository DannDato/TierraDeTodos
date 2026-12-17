import useBackgroundImage from "./useBackgroundImage";
import mapaImage from "../img/mapa.png";

function Background({
  backgroundImage,
  overlayColor = "#0f0f0f",
  blur = "7px",
  children,
  className = "",
  ...props
}) {
  const { image, handleError } = useBackgroundImage({ backgroundImage, fallback: mapaImage });

  return (
    <section id="inicio" className={`relative ${className}`} {...props}>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{ backgroundColor: overlayColor, "--dashboard-background": overlayColor }}
      >
        <img
          key={image}
          className="absolute inset-0 h-full w-full scale-110 object-cover object-center"
          src={image}
          alt=""
          referrerPolicy="no-referrer"
          style={{ filter: `blur(${blur})` }}
          onError={handleError}
        />
        <div
          className="absolute inset-0 [--fade-end:12rem] md:[--fade-end:17rem]"
          style={{
            background: "linear-gradient(to bottom, color-mix(in srgb, var(--dashboard-background) 26%, transparent), color-mix(in srgb, var(--dashboard-background) 75%, transparent) calc(var(--fade-end) * .57), var(--dashboard-background) var(--fade-end))",
          }}
        />
      </div>
      <div className="absolute inset-0 z-10 flex items-center justify-center bg-cover p-0 md:p-5">
        <div className="z-10 w-full align-middle">
          {children}
        </div>
      </div>
    </section>
  );
}

export default Background;
