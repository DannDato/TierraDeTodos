import useBackgroundImage from "./useBackgroundImage";
import mapaImage from "../img/mapa.png";

function Background({
  backgroundImage,
  overlayColor = "rgba(39, 37, 35, 0.51)",
  blur = "20px",
  children,
  className = "",
  ...props
}) {
  const { image, handleError } = useBackgroundImage({ backgroundImage, fallback: mapaImage });

  return (
    <section id="inicio" className={`relative ${className}`} {...props}>
      <img
        className="pointer-events-none fixed inset-0 z-0 h-full w-full scale-110 object-cover object-center"
        src={image}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        style={{ filter: "blur(" + blur + ")" }}
        onError={handleError}
      />

      {/* Overlay */}
      <div
        className="fixed inset-0 z-[1] bg-cover p-5"
        style={{
          backgroundColor: overlayColor,
          zIndex: 1,
        }}
      >
      </div>
      <div
        className="absolute inset-0 z-10 flex items-center justify-center bg-cover p-0 md:p-5"
        style={{
          zIndex: 10,
        }}
      >
         {/* max-w-[1000px] */}
        <div className="z-10 w-full align-middle">
          {children}
        </div>
      </div>
      <div className="pointer-events-none fixed inset-0 z-[2] bg-gradient-to-t from-black to-transparent" data-aos="fade" data-aos-duration="2000" />
    </section>
  );
}

export default Background;