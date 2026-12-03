const mongoose = require('mongoose');
const dns = require('dns');

const conectarDB = async () => { 
  try { 
    const uri = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/zenspacebd';
    if (uri.startsWith('mongodb+srv://')) {
      dns.setServers(['8.8.8.8', '1.1.1.1']);
    }
    console.log(`Intentando conectar a MongoDB en: ${uri}...`);
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 10000, 
      connectTimeoutMS: 10000
    });
    console.log(' Conectado exitosamente a MongoDB - ZenSpace');
  } catch (error) {
    console.error(' Error detallado de conexión a MongoDB:', error.message);
    throw error;
  }
};

module.exports = conectarDB;