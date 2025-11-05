import Head from 'next/head';
import dynamic from 'next/dynamic';

const PixelAvatar = dynamic(() => import('../components/PixelAvatar'), { ssr: false });

export default function Home() {
  return (
    <>
      <Head>
        <title>Animated Pixel Avatar</title>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta name="description" content="Generate a real-time animated pixel-style avatar from your webcam" />
      </Head>
      <main>
        <div className="container">
          <h1 style={{marginBottom:12}}>Animated Pixel Avatar</h1>
          <p className="small" style={{marginTop:0, marginBottom:20}}>A web app that detects your face and renders a live pixel-style avatar that blinks and talks.</p>
          <PixelAvatar />
          <p className="footer">Privacy: Video stays on-device and never leaves your browser.</p>
        </div>
      </main>
    </>
  );
}
