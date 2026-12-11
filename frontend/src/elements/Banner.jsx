import useBackgroundImage from "./useBackgroundImage";

function Banner({
  backgroundImage,
  overlayColor = "rgba(32, 32, 32, 0.6)",
  blur = "10px",
  children,
  className = "",
  ...props
}) {
  const { image, handleError } = useBackgroundImage({
    backgroundImage,
    fallback: "/img/banner2.webp",
  });

  return (
    <section id="inicio" className={`relative h-[600px] md:h-[800px] lg:h-[1000px] overflow-hidden ${className}`} {...props}>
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
        className="fixed top-0 left-0 w-full h-full bg-cover inset-0 pointer-events-none"
        style={{
          backgroundColor: overlayColor,
          zIndex: 1,
        }}
      ></div>

      {/* Contenido en primer plano */}
      <div className="absolute inset-0 flex items-center justify-center text-center p-5 z-20">
        <div className="w-full z-20 pt-10">
          {children}
        </div>
      </div>

      <div
        className="fixed top-0 left-0 w-full h-full bg-cover bg-gradient-to-t from-black to-transparent pointer-events-none"
        style={{ zIndex: 2 }}
        data-aos="fade"
        data-aos-duration="2000"
      />
    </section>
  );
}

export default Banner;