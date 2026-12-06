import {manejar} from '../../src/api.js';

export const onRequest = ({request, env}) => manejar(request, env);
