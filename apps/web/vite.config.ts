import {defineConfig,loadEnv} from 'vite';
export default defineConfig(({mode})=>{
 const env=loadEnv(mode,'../..','');
 return {base:'./',server:{host:'localhost',port:5173,strictPort:true,proxy:{'/api':{target:'http://127.0.0.1:'+(env.PORT||3101),changeOrigin:true}}}};
});
