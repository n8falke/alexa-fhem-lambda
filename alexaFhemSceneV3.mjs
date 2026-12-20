import https from 'https';
import { randomUUID } from 'node:crypto';

const FHEM_BASE = process.env.FHEM_BASE || '/fhem/?XHR=1&cmd=';
const FHEM_HOST = process.env.FHEM_HOST;
const FHEM_PORT = process.env.FHEM_PORT || 443;
const FHEM_USER = process.env.FHEM_USER || 'alexa';
const FHEM_PASS = process.env.FHEM_PASS;

// ------------------------------------------------- connection to home

class Request {
	constructor( event )
	{
		this.event = event;
		this._response =
		{
			header:
			{
				namespace: event.directive.header.namespace,
				name: `${event.directive.header.name}.Response`,
				payloadVersion: "3",
				messageId: randomUUID()
			},
			payload: {}
		};
		if ( event.directive.header.correlationToken )
			this._response.header.correlationToken = event.directive.header.correlationToken;
	}

	send( context )
	{
		console.log( this._response );
		if ( context )
			console.log( context );
		return context ? { context, event: this._response }
		                              : { event: this._response };
	}

	respond( context )
	{
		if ( this.event.directive.endpoint )
			this._response.endpoint = { endpointId: this.event.directive.endpoint.endpointId }
		return this.send( context );
	}

	errorResponse( type, message )
	{
		this._response.payload = { type, message };
		return this.respond();
	}

	fhemReq( cmd )
	{
		return new Promise( ( resolve, reject ) =>
		{
			console.log( "fhemReq ", cmd );
			https.get(
					{
						hostname: FHEM_HOST,
						port:     FHEM_PORT,
						path:     FHEM_BASE + encodeURIComponent( cmd ),
						//rejectUnauthorized: false,
						headers:  { accept: '*/*' },
						auth:     FHEM_USER + ':' + FHEM_PASS
					},
					( response ) =>
					{
						let str = '';
						response.on( 'data', ( chunk ) => { str += chunk.toString('utf-8'); });
						response.on( 'end', () =>
								{
									console.log( `fhem: ${str || 'no answere'}` );
									try {
										resolve( str ? ( response.headers['content-type'] == 'application/json; charset=utf-8' ? JSON.parse( str ) : str )
									                 : { } );
									} catch ( e ) {
										reject( { type: 'INTERNAL_ERROR', message: 'JSON parse error ' + e } );
									}
								} );
						response.on( 'error', ( e ) => { reject( { type: 'BRIDGE_UNREACHABLE', message: 'Kommunikationsfehler ' + e } ); } );
					}
				).on( 'error', ( e ) => { reject( { type: 'INTERNAL_ERROR', message: 'HTTPS error ' + e } ); } ).end();
		} );
	}
}


// --------------- Functions that control the skill's behaviour -----------------------

/**
 * Alexa.Discovery::Discover
 */
async function handleDiscovery( request )
{
	if ( request.event.directive.header.name != 'Discover' )
		return request.errorResponse( 'INVALID_DIRECTIVE', 'Only Discover in namespace Alexa.Discovery is supported' );

	try {
		const result = await request.fhemReq( 'jsonlist2 EchoCap=scene EchoDesc' );
		if ( !result || ! result.Results || !result.Results.length )
			return request.errorResponse( "BRIDGE_UNREACHABLE", "Keine Antwort vom Server" );
		const devices = [];
		let getScenes = '';
		for ( const dev of result.Results )
		{
			devices.push( { name: dev.Name, desc: dev.Attributes.EchoDesc } );
			getScenes += ',' + dev.Name;
		}

		const scenesResult = await request.fhemReq( `get ${getScenes.slice(1)} scenes` );
		const endpoints = request._response.payload.endpoints = [];
		const scenes = scenesResult.split(/\n\n/).map( (str) => str.split(/\n/) );
		for ( let i = 0; i < devices.length; ++i )
			for ( const friendlyName of scenes[i] )
				endpoints.push(
				{
					endpointId: friendlyName.replace(/[^a-zA-Z0-9]/g,'_'),
					friendlyName,
					description: `${friendlyName} ${devices[i].desc}`,
					manufacturerName: 'FHEM scene',
					displayCategories: [ "ACTIVITY_TRIGGER" ],
					cookie: { dev: devices[i].name, scene: friendlyName },
					capabilities: [ {
					  type: "AlexaInterface",
					  interface: "Alexa.SceneController",
					  version : "3",
					  supportsDeactivation : false,
					  proactivelyReported : false
					} ],
				} );
		return request.send();
	} catch ( e ) {
		return request.errorResponse( e?.type || 'INTERNAL_ERROR', e?.message || 'HTTPS error ' + e );
	}
}


/**
 * Alexa.SceneController::*
 */
async function controlRequest( request )
{
	const dev = request.event.directive.endpoint.cookie.dev;
	if ( !dev )
		throw new Error( 'no heating device in cookies' );
	// let target = request.event.directive.header.name == 'Activate' ? 'on' : 'off';
	try {
		await request.fhemReq( `set ${dev} scene ${request.event.directive.endpoint.endpointId}` );
		request._response.header.name = 'ActivationStarted';
		request._response.payload = {
			cause: { type: 'VOICE_INTERACTION' },
			timestamp: new Date()
		};
		return request.send( {} ); // send with context
	} catch ( e ) {
		return request.errorResponse( e?.type || 'INTERNAL_ERROR', e?.message || 'HTTPS error ' + e );
	}
}

// --------------- Main handler -----------------------
export const handler = async ( event ) => {
	let request;
	try
	{
		request = new Request( event );

		console.log(event.directive);

		switch ( event.directive.header.namespace )
		{
			case 'Alexa.Discovery': return await handleDiscovery( request );

			case 'Alexa':
				switch ( event.directive.header.name )
				{
					case 'ReportState':
						request._response.header.name = "StateReport";
						return request.respond( { } );
				}
				return request.errorResponse( 'INVALID_DIRECTIVE', 'ReportState expected' );

			case 'Alexa.SceneController':
				return await controlRequest( request );

			default:
				return request.errorResponse( 'INVALID_DIRECTIVE',
				                              `Not supported: ${event.directive.header.namespace}::${event.directive.header.name}` );
		}
	} catch (err)
	{
		console.log(err.stack || err);
		return request.errorResponse( 'INTERNAL_ERROR', 'Exception: ' + ( err?.message || err ) );
	}
};
