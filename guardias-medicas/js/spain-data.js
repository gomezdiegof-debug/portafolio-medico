/**
 * Datos geográficos de España: 50 provincias + Ceuta y Melilla (52 territorios),
 * códigos ISO 3166-2 de Comunidades Autónomas para Nager.Date API y municipios principales
 * con carga opcional en vivo del catálogo completo del INE (OpenDataSoft).
 */
(function (global) {
  'use strict';

  const MONTHS_ES = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];

  const WEEKDAYS_SHORT_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
  const WEEKDAYS_FULL_ES = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

  const SPAIN_PROVINCES = [
    {
      code: '01', name: 'Álava (Araba)', ccaa: 'País Vasco', ccaaCode: 'ES-PV',
      municipalities: ['Vitoria-Gasteiz', 'Llodio (Laudio)', 'Amurrio', 'Salvatierra (Agurain)', 'Oyón-Oion', 'Laguardia', 'Iruña de Oca', 'Alegría-Dulantzi', 'Labastida', 'Artziniega']
    },
    {
      code: '02', name: 'Albacete', ccaa: 'Castilla-La Mancha', ccaaCode: 'ES-CM',
      municipalities: ['Albacete', 'Hellín', 'Villarrobledo', 'Almansa', 'La Roda', 'Caudete', 'Tobarra', 'Tarazona de la Mancha', 'Casas-Ibáñez', 'Alcaraz', 'Elche de la Sierra', 'Chinchilla de Montearagón']
    },
    {
      code: '03', name: 'Alicante (Alacant)', ccaa: 'Comunitat Valenciana', ccaaCode: 'ES-VC',
      municipalities: ['Alicante', 'Elche', 'Torrevieja', 'Orihuela', 'Benidorm', 'Alcoy', 'San Vicente del Raspeig', 'Elda', 'Dénia', 'Villena', 'Petrer', 'Villajoyosa', 'Santa Pola', 'Calpe', 'Jávea', 'Novelda', 'Ibi', 'Crevillent']
    },
    {
      code: '04', name: 'Almería', ccaa: 'Andalucía', ccaaCode: 'ES-AN',
      municipalities: ['Almería', 'Roquetas de Mar', 'El Ejido', 'Níjar', 'Vícar', 'Adra', 'Huércal-Overa', 'Huércal de Almería', 'Vera', 'Cuevas del Almanzora', 'Berja', 'Albox', 'Garrucha', 'Mojácar', 'Vélez-Rubio']
    },
    {
      code: '33', name: 'Asturias', ccaa: 'Principado de Asturias', ccaaCode: 'ES-AS',
      municipalities: ['Oviedo', 'Gijón', 'Avilés', 'Siero', 'Langreo', 'Mieres', 'Castrillón', 'San Martín del Rey Aurelio', 'Corvera de Asturias', 'Villaviciosa', 'Llanera', 'Llanes', 'Cangas del Narcea', 'Laviana', 'Valdés', 'Lena', 'Cangas de Onís', 'Pravia', 'Tineo', 'Navia', 'Ribadesella', 'Grado']
    },
    {
      code: '05', name: 'Ávila', ccaa: 'Castilla y León', ccaaCode: 'ES-CL',
      municipalities: ['Ávila', 'Arévalo', 'Arenas de San Pedro', 'Las Navas del Marqués', 'Candeleda', 'Sotillo de la Adrada', 'El Tiemblo', 'Cebreros', 'La Adrada', 'El Barco de Ávila', 'Piedrahíta', 'Madrigal de las Altas Torres']
    },
    {
      code: '06', name: 'Badajoz', ccaa: 'Extremadura', ccaaCode: 'ES-EX',
      municipalities: ['Badajoz', 'Mérida', 'Don Benito', 'Almendralejo', 'Villanueva de la Serena', 'Zafra', 'Montijo', 'Villafranca de los Barros', 'Olivenza', 'Jerez de los Caballeros', 'Azuaga', 'Llerena', 'Guareña', 'Castuera', 'Fregenal de la Sierra', 'Herrera del Duque']
    },
    {
      code: '07', name: 'Balears, Illes', ccaa: 'Illes Balears', ccaaCode: 'ES-IB',
      municipalities: ['Palma', 'Calvià', 'Ibiza (Eivissa)', 'Manacor', 'Llucmajor', 'Marratxí', 'Santa Eulària des Riu', 'Inca', 'Ciutadella de Menorca', 'Maó-Mahón', 'Sant Josep de sa Talaia', 'Sant Antoni de Portmany', 'Alcúdia', 'Felanitx', 'Pollença', 'Sóller', 'Formentera']
    },
    {
      code: '08', name: 'Barcelona', ccaa: 'Cataluña', ccaaCode: 'ES-CT',
      municipalities: ['Barcelona', 'L\'Hospitalet de Llobregat', 'Terrassa', 'Badalona', 'Sabadell', 'Mataró', 'Santa Coloma de Gramenet', 'Sant Cugat del Vallès', 'Cornellà de Llobregat', 'Sant Boi de Llobregat', 'Rubí', 'Manresa', 'Vilanova i la Geltrú', 'Castelldefels', 'Viladecans', 'Granollers', 'El Prat de Llobregat', 'Vic', 'Igualada', 'Berga', 'Vilafranca del Penedès', 'Sitges']
    },
    {
      code: '09', name: 'Burgos', ccaa: 'Castilla y León', ccaaCode: 'ES-CL',
      municipalities: ['Burgos', 'Miranda de Ebro', 'Aranda de Duero', 'Briviesca', 'Medina de Pomar', 'Villarcayo de Merindad de Castilla la Vieja', 'Lerma', 'Salas de los Infantes', 'Roa', 'Melgar de Fernamental', 'Belorado', 'Espinosa de los Monteros']
    },
    {
      code: '10', name: 'Cáceres', ccaa: 'Extremadura', ccaaCode: 'ES-EX',
      municipalities: ['Cáceres', 'Plasencia', 'Navalmoral de la Mata', 'Coria', 'Miajadas', 'Trujillo', 'Talayuela', 'Moraleja', 'Jaraíz de la Vera', 'Arroyo de la Luz', 'Valencia de Alcántara', 'Hervás', 'Jarandilla de la Vera', 'Logrosán', 'Guadalupe']
    },
    {
      code: '11', name: 'Cádiz', ccaa: 'Andalucía', ccaaCode: 'ES-AN',
      municipalities: ['Cádiz', 'Jerez de la Frontera', 'Algeciras', 'San Fernando', 'El Puerto de Santa María', 'Chiclana de la Frontera', 'Sanlúcar de Barrameda', 'La Línea de la Concepción', 'Puerto Real', 'Arcos de la Frontera', 'San Roque', 'Rota', 'Los Barrios', 'Barbate', 'Conil de la Frontera', 'Chipiona', 'Tarifa', 'Ubrique', 'Vejer de la Frontera']
    },
    {
      code: '39', name: 'Cantabria', ccaa: 'Cantabria', ccaaCode: 'ES-CB',
      municipalities: ['Santander', 'Torrelavega', 'Castro-Urdiales', 'Camargo', 'Piélagos', 'El Astillero', 'Santa Cruz de Bezana', 'Laredo', 'Santoña', 'Los Corrales de Buelna', 'Reinosa', 'Cabezón de la Sal', 'Suances', 'San Vicente de la Barquera', 'Potes', 'Colindres', 'Comillas']
    },
    {
      code: '12', name: 'Castellón (Castelló)', ccaa: 'Comunitat Valenciana', ccaaCode: 'ES-VC',
      municipalities: ['Castellón de la Plana', 'Vila-real', 'Burriana', 'La Vall d\'Uixó', 'Vinaròs', 'Benicarló', 'Almassora', 'Onda', 'Benicàssim', 'Nules', 'L\'Alcora', 'Oropesa del Mar', 'Segorbe', 'Peñíscola', 'Morella']
    },
    {
      code: '51', name: 'Ceuta', ccaa: 'Ceuta', ccaaCode: 'ES-CE',
      municipalities: ['Ceuta']
    },
    {
      code: '13', name: 'Ciudad Real', ccaa: 'Castilla-La Mancha', ccaaCode: 'ES-CM',
      municipalities: ['Ciudad Real', 'Puertollano', 'Tomelloso', 'Alcázar de San Juan', 'Valdepeñas', 'Manzanares', 'Daimiel', 'La Solana', 'Miguelturra', 'Campo de Criptana', 'Socuéllamos', 'Bolaños de Calatrava', 'Almagro', 'Villanueva de los Infantes', 'Almadén']
    },
    {
      code: '14', name: 'Córdoba', ccaa: 'Andalucía', ccaaCode: 'ES-AN',
      municipalities: ['Córdoba', 'Lucena', 'Puente Genil', 'Montilla', 'Priego de Córdoba', 'Palma del Río', 'Cabra', 'Baena', 'Pozoblanco', 'La Carlota', 'Aguilar de la Frontera', 'Peñarroya-Pueblonuevo', 'Fuente Palmera', 'Rute', 'Fernán-Núñez', 'Montoro', 'Hinojosa del Duque']
    },
    {
      code: '15', name: 'Coruña, A', ccaa: 'Galicia', ccaaCode: 'ES-GA',
      municipalities: ['A Coruña', 'Santiago de Compostela', 'Ferrol', 'Narón', 'Oleiros', 'Carballo', 'Arteixo', 'Ames', 'Culleredo', 'Ribeira', 'Cambre', 'Boiro', 'Teo', 'Sada', 'Noia', 'Fene', 'Betanzos', 'Ordes', 'Rianxo', 'Cee', 'Melide', 'As Pontes de García Rodríguez']
    },
    {
      code: '16', name: 'Cuenca', ccaa: 'Castilla-La Mancha', ccaaCode: 'ES-CM',
      municipalities: ['Cuenca', 'Tarancón', 'Quintanar del Rey', 'San Clemente', 'Las Pedroñeras', 'Motilla del Palancar', 'Mota del Cuervo', 'Iniesta', 'Horcajo de Santiago', 'Belmonte', 'Priego', 'Huete', 'Cañete']
    },
    {
      code: '17', name: 'Girona', ccaa: 'Cataluña', ccaaCode: 'ES-CT',
      municipalities: ['Girona', 'Figueres', 'Blanes', 'Lloret de Mar', 'Olot', 'Salt', 'Palafrugell', 'Sant Feliu de Guíxols', 'Roses', 'Banyoles', 'Palamós', 'Santa Coloma de Farners', 'Ripoll', 'Puigcerdà', 'La Bisbal d\'Empordà', 'Cadaqués']
    },
    {
      code: '18', name: 'Granada', ccaa: 'Andalucía', ccaaCode: 'ES-AN',
      municipalities: ['Granada', 'Motril', 'Almuñécar', 'Armilla', 'Maracena', 'Loja', 'Baza', 'Las Gabias', 'La Zubia', 'Guadix', 'Albolote', 'Atarfe', 'Santa Fe', 'Churriana de la Vega', 'Salobreña', 'Huéscar', 'Órgiva', 'Alhama de Granada']
    },
    {
      code: '19', name: 'Guadalajara', ccaa: 'Castilla-La Mancha', ccaaCode: 'ES-CM',
      municipalities: ['Guadalajara', 'Azuqueca de Henares', 'Alovera', 'El Casar', 'Cabanillas del Campo', 'Marchamalo', 'Villanueva de la Torre', 'Sigüenza', 'Molina de Aragón', 'Brihuega', 'Cifuentes', 'Pastrana', 'Jadraque']
    },
    {
      code: '20', name: 'Guipúzcoa (Gipuzkoa)', ccaa: 'País Vasco', ccaaCode: 'ES-PV',
      municipalities: ['Donostia / San Sebastián', 'Irun', 'Errenteria', 'Eibar', 'Zarautz', 'Arrasate / Mondragón', 'Hernani', 'Tolosa', 'Lasarte-Oria', 'Hondarribia', 'Pasaia', 'Azpeitia', 'Bergara', 'Andoain', 'Beasain', 'Oñati', 'Zumarraga', 'Elgoibar', 'Ordizia']
    },
    {
      code: '21', name: 'Huelva', ccaa: 'Andalucía', ccaaCode: 'ES-AN',
      municipalities: ['Huelva', 'Lepe', 'Almonte', 'Moguer', 'Isla Cristina', 'Aljaraque', 'Ayamonte', 'Cartaya', 'Punta Umbría', 'Bollullos Par del Condado', 'Valverde del Camino', 'Gibraleón', 'La Palma del Condado', 'Palos de la Frontera', 'Aracena', 'Minas de Riotinto', 'Cortegana']
    },
    {
      code: '22', name: 'Huesca', ccaa: 'Aragón', ccaaCode: 'ES-AR',
      municipalities: ['Huesca', 'Monzón', 'Barbastro', 'Fraga', 'Jaca', 'Sabiñánigo', 'Binéfar', 'Sariñena', 'Tamarite de Litera', 'Graus', 'Aínsa-Sobrarbe', 'Benasque', 'Ayerbe', 'Biescas', 'Almudévar']
    },
    {
      code: '23', name: 'Jaén', ccaa: 'Andalucía', ccaaCode: 'ES-AN',
      municipalities: ['Jaén', 'Linares', 'Andújar', 'Úbeda', 'Martos', 'Alcalá la Real', 'Bailén', 'Baeza', 'La Carolina', 'Torredelcampo', 'Torredonjimeno', 'Jódar', 'Mancha Real', 'Villacarrillo', 'Alcaudete', 'Mengíbar', 'Cazorla', 'Beas de Segura']
    },
    {
      code: '24', name: 'León', ccaa: 'Castilla y León', ccaaCode: 'ES-CL',
      municipalities: ['León', 'Ponferrada', 'San Andrés del Rabanedo', 'Villaquilambre', 'Astorga', 'La Bañeza', 'Villablino', 'Bembibre', 'Valverde de la Virgen', 'Cacabelos', 'Valencia de Don Juan', 'Sariegos', 'Fabero', 'La Robla', 'Camponaraya', 'Carracedelo', 'Toreno', 'Cistierna', 'Sahagún', 'Villafranca del Bierzo', 'Boñar', 'Mansilla de las Mulas', 'Riaño', 'Benavides', 'Veguellina de Órbigo', 'Pola de Gordón', 'Santa María del Páramo', 'Toral de los Vados']
    },
    {
      code: '25', name: 'Lleida', ccaa: 'Cataluña', ccaaCode: 'ES-CT',
      municipalities: ['Lleida', 'Tàrrega', 'Balaguer', 'Mollerussa', 'La Seu d\'Urgell', 'Cervera', 'Solsona', 'Alcarràs', 'Tremp', 'Les Borges Blanques', 'Vielha e Mijaran', 'Sort', 'Guissona', 'Bellpuig', 'Agramunt']
    },
    {
      code: '27', name: 'Lugo', ccaa: 'Galicia', ccaaCode: 'ES-GA',
      municipalities: ['Lugo', 'Monforte de Lemos', 'Viveiro', 'Vilalba', 'Sarria', 'Foz', 'Ribadeo', 'Burela', 'Chantada', 'Guitiriz', 'Outeiro de Rei', 'Castro de Rei', 'Mondoñedo', 'Quiroga', 'Becerreá', 'A Fonsagrada']
    },
    {
      code: '28', name: 'Madrid', ccaa: 'Comunidad de Madrid', ccaaCode: 'ES-MD',
      municipalities: ['Madrid', 'Móstoles', 'Alcalá de Henares', 'Fuenlabrada', 'Leganés', 'Getafe', 'Alcorcón', 'Torrejón de Ardoz', 'Parla', 'Alcobendas', 'Las Rozas de Madrid', 'San Sebastián de los Reyes', 'Rivas-Vaciamadrid', 'Pozuelo de Alarcón', 'Coslada', 'Valdemoro', 'Majadahonda', 'Collado Villalba', 'Aranjuez', 'Arganda del Rey', 'Boadilla del Monte', 'Pinto', 'Colmenar Viejo', 'San Fernando de Henares', 'Tres Cantos', 'San Lorenzo de El Escorial', 'Buitrago del Lozoya']
    },
    {
      code: '29', name: 'Málaga', ccaa: 'Andalucía', ccaaCode: 'ES-AN',
      municipalities: ['Málaga', 'Marbella', 'Mijas', 'Vélez-Málaga', 'Fuengirola', 'Torremolinos', 'Estepona', 'Benalmádena', 'Rincón de la Victoria', 'Antequera', 'Alhaurín de la Torre', 'Ronda', 'Cártama', 'Alhaurín el Grande', 'Coín', 'Nerja', 'Torrox', 'Álora', 'Archidona', 'Campillos']
    },
    {
      code: '52', name: 'Melilla', ccaa: 'Melilla', ccaaCode: 'ES-ML',
      municipalities: ['Melilla']
    },
    {
      code: '30', name: 'Murcia', ccaa: 'Región de Murcia', ccaaCode: 'ES-MC',
      municipalities: ['Murcia', 'Cartagena', 'Lorca', 'Molina de Segura', 'Alcantarilla', 'Torre-Pacheco', 'Águilas', 'Cieza', 'Yecla', 'San Javier', 'Totana', 'Mazarrón', 'Caravaca de la Cruz', 'Jumilla', 'San Pedro del Pinatar', 'Las Torres de Cotillas', 'Alhama de Murcia', 'La Unión', 'Archena', 'Mula']
    },
    {
      code: '31', name: 'Navarra', ccaa: 'Comunidad Foral de Navarra', ccaaCode: 'ES-NC',
      municipalities: ['Pamplona / Iruña', 'Tudela', 'Valle de Egüés', 'Burlada', 'Barañáin', 'Zizur Mayor', 'Estella-Lizarra', 'Aranguren', 'Tafalla', 'Ansoáin', 'Villava', 'Berriozar', 'Baztan', 'Corella', 'Cintruénigo', 'Altsasu / Alsasua', 'Sangüesa', 'Elizondo']
    },
    {
      code: '32', name: 'Ourense', ccaa: 'Galicia', ccaaCode: 'ES-GA',
      municipalities: ['Ourense', 'O Carballiño', 'Verín', 'O Barco de Valdeorras', 'Barbadás', 'Xinzo de Limia', 'O Pereiro de Aguiar', 'Allariz', 'Celanova', 'Ribadavia', 'A Rúa', 'Maceda', 'Bande', 'A Pobra de Trives', 'Viana do Bolo']
    },
    {
      code: '34', name: 'Palencia', ccaa: 'Castilla y León', ccaaCode: 'ES-CL',
      municipalities: ['Palencia', 'Aguilar de Campoo', 'Guardo', 'Venta de Baños', 'Villamuriel de Cerrato', 'Saldaña', 'Dueñas', 'Cervera de Pisuerga', 'Herrera de Pisuerga', 'Carrión de los Condes', 'Paredes de Nava', 'Osorno la Mayor', 'Frómista', 'Velilla del Río Carrión']
    },
    {
      code: '35', name: 'Palmas, Las', ccaa: 'Canarias', ccaaCode: 'ES-CN',
      municipalities: ['Las Palmas de Gran Canaria', 'Telde', 'Santa Lucía de Tirajana', 'Arrecife', 'San Bartolomé de Tirajana', 'Puerto del Rosario', 'Arucas', 'Agüimes', 'Ingenio', 'Gáldar', 'Teguise', 'Tías', 'La Oliva', 'Pájara', 'Mogán', 'San Bartolomé', 'Yaiza', 'Santa Brígida', 'Tuineje']
    },
    {
      code: '36', name: 'Pontevedra', ccaa: 'Galicia', ccaaCode: 'ES-GA',
      municipalities: ['Vigo', 'Pontevedra', 'Vilagarcía de Arousa', 'Redondela', 'Cangas', 'Marín', 'Ponteareas', 'A Estrada', 'Lalín', 'O Porriño', 'Moaña', 'Nigrán', 'Sanxenxo', 'Tui', 'Poio', 'Mos', 'Gondomar', 'Tomiño', 'Cambados', 'Bueu', 'Baiona', 'O Grove', 'A Guarda']
    },
    {
      code: '26', name: 'Rioja, La', ccaa: 'La Rioja', ccaaCode: 'ES-RI',
      municipalities: ['Logroño', 'Calahorra', 'Arnedo', 'Haro', 'Lardero', 'Alfaro', 'Nájera', 'Villamediana de Iregua', 'Santo Domingo de la Calzada', 'Autol', 'Pradejón', 'Rincón de Soto', 'Ezcaray', 'Cervera del Río Alhama', 'Torrecilla en Cameros']
    },
    {
      code: '37', name: 'Salamanca', ccaa: 'Castilla y León', ccaaCode: 'ES-CL',
      municipalities: ['Salamanca', 'Santa Marta de Tormes', 'Béjar', 'Ciudad Rodrigo', 'Villamayor', 'Carbajosa de la Sagrada', 'Peñaranda de Bracamonte', 'Guijuelo', 'Alba de Tormes', 'Vitigudino', 'Ledesma', 'Tamames', 'Lumbrales', 'La Alberca', 'Fuentes de Oñoro']
    },
    {
      code: '38', name: 'Santa Cruz de Tenerife', ccaa: 'Canarias', ccaaCode: 'ES-CN',
      municipalities: ['Santa Cruz de Tenerife', 'San Cristóbal de La Laguna', 'Arona', 'Adeje', 'Granadilla de Abona', 'La Orotava', 'Los Realejos', 'Puerto de la Cruz', 'Candelaria', 'Icod de los Vinos', 'Los Llanos de Aridane', 'Santa Cruz de la Palma', 'Tacoronte', 'Güímar', 'San Sebastián de la Gomera', 'Valverde', 'El Paso', 'Guía de Isora']
    },
    {
      code: '40', name: 'Segovia', ccaa: 'Castilla y León', ccaaCode: 'ES-CL',
      municipalities: ['Segovia', 'El Espinar', 'Cuéllar', 'Palazuelos de Eresma', 'Real Sitio de San Ildefonso', 'La Lastrilla', 'Cantalejo', 'Nava de la Asunción', 'Carbonero el Mayor', 'Riaza', 'Sepúlveda', 'Coca', 'Ayllón', 'Villacastín']
    },
    {
      code: '41', name: 'Sevilla', ccaa: 'Andalucía', ccaaCode: 'ES-AN',
      municipalities: ['Sevilla', 'Dos Hermanas', 'Alcalá de Guadaíra', 'Utrera', 'Mairena del Aljarafe', 'Écija', 'La Rinconada', 'Los Palacios y Villafranca', 'Coria del Río', 'Carmona', 'Morón de la Frontera', 'Lebrija', 'Camas', 'Tomares', 'Osuna', 'Bormujos', 'San Juan de Aznalfarache', 'Marchena', 'Lora del Río', 'Arahal', 'Estepa', 'Cazalla de la Sierra', 'Constantina']
    },
    {
      code: '42', name: 'Soria', ccaa: 'Castilla y León', ccaaCode: 'ES-CL',
      municipalities: ['Soria', 'Almazán', 'El Burgo de Osma-Ciudad de Osma', 'Ólvega', 'San Esteban de Gormaz', 'Ágreda', 'San Leonardo de Yagüe', 'Golmayo', 'Covaleda', 'Arcos de Jalón', 'Duruelo de la Sierra', 'Berlanga de Duero', 'Vinuesa', 'Medinaceli']
    },
    {
      code: '43', name: 'Tarragona', ccaa: 'Cataluña', ccaaCode: 'ES-CT',
      municipalities: ['Tarragona', 'Reus', 'El Vendrell', 'Cambrils', 'Tortosa', 'Salou', 'Calafell', 'Valls', 'Vila-seca', 'Amposta', 'Torredembarra', 'Sant Carles de la Ràpita', 'Cunit', 'Montblanc', 'Móra d\'Ebre', 'Gandesa', 'Falset']
    },
    {
      code: '44', name: 'Teruel', ccaa: 'Aragón', ccaaCode: 'ES-AR',
      municipalities: ['Teruel', 'Alcañiz', 'Andorra', 'Calamocha', 'Calanda', 'Alcorisa', 'Utrillas', 'Cella', 'Monreal del Campo', 'Valderrobres', 'Albarracín', 'Mora de Rubielos', 'Montalbán', 'Hijar']
    },
    {
      code: '45', name: 'Toledo', ccaa: 'Castilla-La Mancha', ccaaCode: 'ES-CM',
      municipalities: ['Toledo', 'Talavera de la Reina', 'Illescas', 'Seseña', 'Torrijos', 'Ocaña', 'Fuensalida', 'Sonseca', 'Quintanar de la Orden', 'Yuncos', 'Bargas', 'Madridejos', 'Consuegra', 'Mora', 'Villacañas', 'La Puebla de Montalbán', 'Tembleque', 'Oropesa']
    },
    {
      code: '46', name: 'Valencia (València)', ccaa: 'Comunitat Valenciana', ccaaCode: 'ES-VC',
      municipalities: ['Valencia', 'Torrent', 'Gandia', 'Paterna', 'Sagunto', 'Alzira', 'Mislata', 'Burjassot', 'Ontinyent', 'Aldaia', 'Manises', 'Xirivella', 'Alaquàs', 'Xàtiva', 'Sueca', 'Catarroja', 'Algemesí', 'Cullera', 'Requena', 'Utiel', 'Llíria', 'Carcaixent', 'Chiva', 'Ayora']
    },
    {
      code: '47', name: 'Valladolid', ccaa: 'Castilla y León', ccaaCode: 'ES-CL',
      municipalities: ['Valladolid', 'Laguna de Duero', 'Arroyo de la Encomienda', 'Medina del Campo', 'Tordesillas', 'Tudela de Duero', 'Íscar', 'Peñafiel', 'Medina de Rioseco', 'Simancas', 'Zaratán', 'Cistérniga', 'Olmedo', 'Boecillo', 'Mojados', 'Pedrajas de San Esteban', 'Mayorga']
    },
    {
      code: '48', name: 'Vizcaya (Bizkaia)', ccaa: 'País Vasco', ccaaCode: 'ES-PV',
      municipalities: ['Bilbao', 'Barakaldo', 'Getxo', 'Santurtzi', 'Portugalete', 'Basauri', 'Leioa', 'Durango', 'Galdakao', 'Sestao', 'Erandio', 'Amorebieta-Etxano', 'Mungia', 'Gernika-Lumo', 'Bermeo', 'Ermua', 'Sopela', 'Balmaseda', 'Ondarroa', 'Lekeitio', 'Markina-Xemein']
    },
    {
      code: '49', name: 'Zamora', ccaa: 'Castilla y León', ccaaCode: 'ES-CL',
      municipalities: ['Zamora', 'Benavente', 'Toro', 'Morales del Vino', 'Villaralbo', 'Fuentesaúco', 'Puebla de Sanabria', 'Villalpando', 'Alcañices', 'Fermoselle', 'Bermillo de Sayago', 'Tábara', 'Coreses', 'Camarzana de Tera']
    },
    {
      code: '50', name: 'Zaragoza', ccaa: 'Aragón', ccaaCode: 'ES-AR',
      municipalities: ['Zaragoza', 'Calatayud', 'Utebo', 'Ejea de los Caballeros', 'Tarazona', 'Caspe', 'La Almunia de Doña Godina', 'Tauste', 'Cuarte de Huerva', 'Zuera', 'Alagón', 'La Puebla de Alfindén', 'Borja', 'Épila', 'Cariñena', 'Daroca', 'Sos del Rey Católico']
    }
  ];

  // Caché en memoria de municipios completos descargados del INE/OpenDataSoft
  const remoteMunicipalityCache = {};

  function getProvinceByCode(code) {
    return SPAIN_PROVINCES.find(function (p) { return p.code === code; }) || SPAIN_PROVINCES[0];
  }

  function sortSpanish(list) {
    return list.slice().sort(function (a, b) {
      return a.localeCompare(b, 'es', { sensitivity: 'base' });
    });
  }

  function mergeUniqueMunicipalities(baseList, extraList) {
    const seen = new Map();
    baseList.concat(extraList || []).forEach(function (name) {
      if (!name) return;
      const trimmed = String(name).trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, trimmed);
      }
    });
    return sortSpanish(Array.from(seen.values()));
  }

  /**
   * Obtiene el catálogo ampliado de todos los municipios INE de una provincia
   * mediante OpenDataSoft (CORS público), con caché en localStorage y fallback
   * instantáneo a la lista integrada.
   */
  async function fetchProvinceMunicipalities(provinceCode) {
    const prov = getProvinceByCode(provinceCode);
    const baseList = sortSpanish(prov.municipalities);

    if (remoteMunicipalityCache[provinceCode]) {
      return remoteMunicipalityCache[provinceCode];
    }

    const storageKey = 'guardias_ine_muni_v1_' + provinceCode;
    try {
      const cached = global.localStorage && global.localStorage.getItem(storageKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const merged = mergeUniqueMunicipalities(baseList, parsed);
          remoteMunicipalityCache[provinceCode] = merged;
          return merged;
        }
      }
    } catch (_e) {
      // Ignorar errores de almacenamiento
    }

    try {
      const allNames = [];
      let offset = 0;
      const limit = 100;
      let total = 1;
      let pages = 0;

      while (offset < total && pages < 5) {
        const url =
          'https://public.opendatasoft.com/api/explore/v2.1/catalog/datasets/georef-spain-municipio/records' +
          '?select=mun_name&where=prov_code%3D%22' + encodeURIComponent(provinceCode) + '%22' +
          '&order_by=mun_name&limit=' + limit + '&offset=' + offset;

        const controller = new AbortController();
        const timer = setTimeout(function () { controller.abort(); }, 4500);
        const resp = await fetch(url, { signal: controller.signal });
        clearTimeout(timer);

        if (!resp.ok) break;
        const data = await resp.json();
        total = data.total_count || 0;
        const results = data.results || [];
        results.forEach(function (r) {
          if (r && r.mun_name) allNames.push(r.mun_name);
        });
        if (results.length < limit) break;
        offset += limit;
        pages += 1;
      }

      if (allNames.length > 0) {
        const merged = mergeUniqueMunicipalities(baseList, allNames);
        remoteMunicipalityCache[provinceCode] = merged;
        try {
          if (global.localStorage) {
            global.localStorage.setItem(storageKey, JSON.stringify(allNames));
          }
        } catch (_e) {
          // Ignorar cuota de localStorage
        }
        return merged;
      }
    } catch (_err) {
      // Sin conexión o timeout: devolver lista integrada sin errores
    }

    return baseList;
  }

  global.SpainData = {
    MONTHS_ES: MONTHS_ES,
    WEEKDAYS_SHORT_ES: WEEKDAYS_SHORT_ES,
    WEEKDAYS_FULL_ES: WEEKDAYS_FULL_ES,
    SPAIN_PROVINCES: SPAIN_PROVINCES,
    getProvinceByCode: getProvinceByCode,
    sortSpanish: sortSpanish,
    mergeUniqueMunicipalities: mergeUniqueMunicipalities,
    fetchProvinceMunicipalities: fetchProvinceMunicipalities
  };
})(window);
