// Vercel Serverless Function Handler
export default async function handler(req, res) {
  // Dynamically import the Express app
  const { default: app } = await import('../backend/dist/index.js');
  
  // Let Express handle the request
  return app(req, res);
}
